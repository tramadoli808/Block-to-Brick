import React, { useState } from 'react';
import {
  dropImprintMember,
  foundPlayerImprint,
  fundImprintSession,
  isMusicReduxActive,
  signNpcToImprint,
  washCashThroughImprint,
} from '../game/musicRedux';
import type { GameState, MusicImprintType } from '../game/types';

interface MusicImprintPanelProps {
  state: GameState;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast?: (msg: string) => void;
  context?: 'crews' | 'music';
}

/**
 * Shared Label / Imprint panel rendered in BOTH the Crews tab and the Music hub.
 * Returns null immediately when the Music Redux plugin is disabled/hibernated.
 */
export const MusicImprintPanel: React.FC<MusicImprintPanelProps> = ({
  state,
  onSetState,
  onToast,
  context = 'music',
}) => {
  const [nameDraft, setNameDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [impType, setImpType] = useState<MusicImprintType>(state.player.gangId ? 'gang_imprint' : 'independent_llc');

  if (!isMusicReduxActive(state)) return null;
  const rx = state.musicRedux;
  if (!rx) return null;
  const imp = rx.playerImprint;
  const activeGang = state.player.gangId
    ? state.gangs.find((g) => g.id === state.player.gangId && g.isActive) ?? null
    : null;

  const signedNpcIds = new Set((imp?.roster ?? []).map((m) => m.npcId).filter(Boolean));
  const signableProfiles = rx.artistProfiles
    .filter((a) => a.alive && (!a.npcId || !signedNpcIds.has(a.npcId)))
    .slice(0, 6);

  return (
    <section className="border border-[#262632] bg-[#111115] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[#ecebe4]">
            {imp ? `${imp.name} [${imp.tag}]` : 'Found Your Label / Imprint'}
          </h4>
          <p className="text-[10px] text-[#9896a3] tabular-nums">
            {imp
              ? `${imp.type === 'gang_imprint' ? 'Gang Imprint' : 'Independent LLC'} · Rep ${imp.reputation} · Treasury $${imp.treasury} · Earned $${imp.totalEarned}${context === 'crews' ? ' · Synced w/ Music Hub' : ''}`
              : 'Launch a clean Independent LLC ($650) or crew-linked Street Gang Imprint ($450).'}
          </p>
        </div>
        {imp && imp.type === 'gang_imprint' && (
          <span className="text-[10px] text-[#4fb477] tabular-nums">
            Washed ${imp.dirtyCashWashed}
          </span>
        )}
      </div>

      {!imp ? (
        <div className="space-y-2 border-t border-[#262632] pt-2.5 text-[10px]">
          <div className="grid grid-cols-2 border border-[#262632] bg-[#0a0a0c]">
            <button
              type="button"
              onClick={() => setImpType('independent_llc')}
              className={`h-7 font-medium ${impType === 'independent_llc' ? 'bg-[#132118] text-[#4fb477]' : 'text-[#9896a3]'}`}
            >
              Independent LLC ($650)
            </button>
            <button
              type="button"
              disabled={!activeGang}
              onClick={() => setImpType('gang_imprint')}
              className={`h-7 border-l border-[#262632] font-medium disabled:opacity-40 ${
                impType === 'gang_imprint' ? 'bg-[#211a10] text-[#d6a754]' : 'text-[#9896a3]'
              }`}
            >
              Gang Imprint ($450)
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4">
            <input
              type="text"
              maxLength={28}
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Imprint name (e.g. Brickhouse Records)"
              className="h-8 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4] sm:col-span-2 focus:border-[#d6a754] focus:outline-none"
            />
            <input
              type="text"
              maxLength={4}
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value.toUpperCase())}
              placeholder="TAG"
              className="h-8 border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] uppercase text-[#ecebe4] focus:border-[#d6a754] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const res = foundPlayerImprint(state, { name: nameDraft, tag: tagDraft, type: impType });
                onSetState(res.state);
                onToast?.(res.msg);
                if (res.ok) {
                  setNameDraft('');
                  setTagDraft('');
                }
              }}
              className="h-8 border border-[#d6a754] bg-[#211a10] px-2.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#ecebe4] whitespace-nowrap"
            >
              Found Label
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 border-t border-[#262632] pt-2.5 text-[10px]">
          {imp.type === 'gang_imprint' && (
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2.5 py-2">
              <div className="min-w-0">
                <div className="font-semibold text-[#d6a754]">
                  Studio Invoice Wash{activeGang ? ` · Linked: ${activeGang.tag}` : ' · Gang Inactive'}
                </div>
                <div className="text-[#9896a3]">Converts $400 cash into clean bank (-12% fee · -6 heat · +5 DA meter)</div>
              </div>
              <button
                type="button"
                disabled={imp.lastWashTurn === state.turn || state.player.cash < 100}
                onClick={() => {
                  const res = washCashThroughImprint(state, 400);
                  onSetState(res.state);
                  onToast?.(res.msg);
                }}
                className="h-7 border border-[#4fb477] bg-[#132118] px-2.5 font-semibold text-[#4fb477] disabled:opacity-40 whitespace-nowrap"
              >
                {imp.lastWashTurn === state.turn ? 'Washed (Done)' : 'Wash $400'}
              </button>
            </div>
          )}

          {/* Signed Roster */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[#9896a3]">
              <span className="font-semibold text-[#ecebe4]">Signed Roster ({imp.roster.filter((m) => m.status === 'active' || m.status === 'beefing').length}/6)</span>
              <span>Label keeps {imp.type === 'gang_imprint' ? '65%' : '55%'} split</span>
            </div>
            {imp.roster.length === 0 ? (
              <div className="text-[#6c6a76]">No artists signed yet. Pick local talent below ($220 bonus).</div>
            ) : (
              <div className="divide-y divide-[#262632] border border-[#262632] bg-[#0a0a0c]">
                {imp.roster.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
                    <div className="min-w-0">
                      <span className={`font-semibold ${m.status === 'fallen' ? 'text-[#6c6a76] line-through' : 'text-[#ecebe4]'}`}>
                        {m.artistName}
                      </span>
                      <span className="text-[#9896a3] tabular-nums">
                        {' '}· {m.role} · Buzz {m.buzz} · Qual {m.quality} · Earned ${m.totalGenerated}
                        {m.status === 'fallen' ? ' · Fallen' : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {m.status !== 'fallen' && (
                        <button
                          type="button"
                          onClick={() => {
                            const res = fundImprintSession(state, m.id);
                            onSetState(res.state);
                            onToast?.(res.msg);
                          }}
                          className="h-6 border border-[#7c5cbf]/70 bg-[#171224] px-2 text-[#d5c6f2] whitespace-nowrap"
                        >
                          Fund $150
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const res = dropImprintMember(state, m.id);
                          onSetState(res.state);
                          onToast?.(res.msg);
                        }}
                        className="h-6 border border-[#262632] bg-[#141419] px-2 text-[#9896a3] hover:text-[#d96363] whitespace-nowrap"
                      >
                        Drop
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Available Local Talent */}
          {signableProfiles.length > 0 && imp.roster.filter((m) => m.status === 'active' || m.status === 'beefing').length < 6 && (
            <div className="space-y-1">
              <div className="text-[#9896a3]">Sign Local Talent ($220)</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {signableProfiles.map((ap) => (
                  <button
                    key={ap.id}
                    type="button"
                    onClick={() => {
                      const res = signNpcToImprint(state, ap.id);
                      onSetState(res.state);
                      onToast?.(res.msg);
                    }}
                    className="flex items-center justify-between gap-2 border border-[#262632] bg-[#0a0a0c] px-2 py-1.5 text-left hover:border-[#d6a754]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#ecebe4]">{ap.stageName}</div>
                      <div className="truncate text-[9px] text-[#9896a3] tabular-nums">
                        {ap.role} · Clout {ap.clout} · {ap.subgenre}
                      </div>
                    </div>
                    <span className="shrink-0 text-[9px] font-semibold text-[#d6a754]">Sign</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
