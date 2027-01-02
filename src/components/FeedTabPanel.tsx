import React, { useMemo, useState } from 'react';
import { Newspaper } from 'lucide-react';
import { playSfx } from '../game/audio';
import { formatDate } from '../game/engine';
import { getActiveSectorKey, getSectorDisplayName } from '../game/region';
import type { FeedCategory, FeedSubTab, GameState, MonthlyLead, StatDelta } from '../game/types';
import { PixelPortrait } from './PixelPortrait';

function deltaClass(tone: StatDelta['tone']): string {
  switch (tone) {
    case 'pos':
      return 'text-[#4fb477]';
    case 'neg':
    case 'heat':
      return 'text-[#d96363]';
    case 'purple':
      return 'text-[#a385e0]';
    case 'gold':
      return 'text-[#d6a754]';
    case 'blue':
      return 'text-[#6fa2d4]';
    case 'bone':
      return 'text-[#d8d4c8]';
    default:
      return 'text-[#9896a3]';
  }
}

export interface FeedTabPanelProps {
  state: GameState;
  feedSubTab: FeedSubTab;
  onChangeFeedSubTab: (sub: FeedSubTab) => void;
  regionEnabled: boolean;
  compact: boolean;
  onPlotLead: (lead: MonthlyLead) => void;
  onResolveEventChoice: (choiceId: string) => void;
  onOpenRag: () => void;
}

export const FeedTabPanel: React.FC<FeedTabPanelProps> = React.memo(({
  state,
  feedSubTab,
  onChangeFeedSubTab,
  regionEnabled,
  compact,
  onPlotLead,
  onResolveEventChoice,
  onOpenRag,
}) => {
  const [feedFilter, setFeedFilter] = useState<'all' | FeedCategory>('all');
  const [feedScope, setFeedScope] = useState<'all' | 'city'>('all');

  const activeSectorKey = getActiveSectorKey(state);
  const filteredFeed = useMemo(
    () =>
      state.feed.filter(
        (f) =>
          (feedFilter === 'all' || f.category === feedFilter) &&
          (!regionEnabled || feedScope === 'all' || !f.sectorKey || f.sectorKey === activeSectorKey)
      ),
    [state.feed, feedFilter, regionEnabled, feedScope, activeSectorKey]
  );

  const visibleNewsWire = useMemo(
    () => (regionEnabled ? state.newsWire : state.newsWire.filter((nw) => nw.scope !== 'regional')),
    [state.newsWire, regionEnabled]
  );

  const activeLeads = useMemo(
    () => (state.monthlyLeads ?? []).filter((l) => !l.claimed),
    [state.monthlyLeads]
  );

  const npcById = useMemo(() => {
    const map = new Map(state.npcs.map((n) => [n.id, n]));
    return map;
  }, [state.npcs]);

  const gangById = useMemo(() => {
    const map = new Map(state.gangs.map((g) => [g.id, g]));
    return map;
  }, [state.gangs]);

  return (
    <div className="touch-scroll h-full overflow-y-auto px-3 pt-3.5 pb-8 sm:px-5 sm:py-4">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        {/* Active Modifier Strip */}
        {state.city.activeModifierLabel && (
          <div className="flex items-center justify-between gap-2 border border-[#4a7ba7]/60 bg-[#121922] px-3 py-2 text-[11px]">
            <span className="flex items-center gap-1.5 text-[#ecebe4] truncate">
              <Newspaper className="h-3.5 w-3.5 shrink-0 text-[#6fa2d4]" />
              <span className="truncate">{state.city.activeModifierLabel}</span>
            </span>
            <span className="shrink-0 text-[10px] text-[#6fa2d4] tabular-nums">APY {state.city.bankApyPct}%/mo</span>
          </div>
        )}

        {/* This Month's Leads */}
        {!state.prison && activeLeads.length > 0 && (
          <section className="border border-[#c8963e]/60 bg-[#16130f] p-2.5">
            <div className="mb-1.5 flex items-center justify-between text-[10px]">
              <span className="font-semibold tracking-wider text-[#d6a754] uppercase">
                ◆ This Month&apos;s Leads
              </span>
              <span className="text-[#9896a3] tabular-nums">
                {activeLeads.length} active
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {activeLeads.map((ld) => (
                <div
                  key={ld.id}
                  className="flex flex-col justify-between gap-1.5 border border-[#262632] bg-[#0a0a0c] p-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold text-[#ecebe4]">{ld.title}</div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#9896a3]">
                      {ld.subtext}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 pt-0.5">
                    <span className="text-[10px] font-medium text-[#d6a754] tabular-nums">{ld.rewardHint}</span>
                    <button
                      type="button"
                      onClick={() => onPlotLead(ld)}
                      className="border border-[#c8963e] bg-[#211a10] px-2 py-0.5 text-[10px] font-semibold text-[#ecebe4] hover:border-[#ecebe4]"
                    >
                      Plot
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 2-way Segmented Sub-Tab */}
        <div className="grid grid-cols-2 border border-[#262632] bg-[#0a0a0c]">
          <button
            type="button"
            onClick={() => onChangeFeedSubTab('life')}
            className={`h-9 text-xs font-medium ${feedSubTab === 'life' ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'}`}
          >
            Life Feed ({state.feed.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeFeedSubTab('news')}
            className={`h-9 border-l border-[#262632] text-xs font-medium ${feedSubTab === 'news' ? 'bg-[#18181f] text-[#ecebe4]' : 'text-[#9896a3]'}`}
          >
            World News ({visibleNewsWire.length})
          </button>
        </div>

        {feedSubTab === 'life' ? (
          <>
            {state.pendingEvent &&
              (!state.prison ||
                state.pendingEvent.templateId.startsWith('auto_prison_') ||
                state.pendingEvent.templateId.startsWith('auto_pregnancy_')) &&
              state.settings.eventPopupMode === 'inline' && (
                <section className="border border-[#d8d4c8] bg-[#111115] p-4">
                  <div className="text-[10px] text-[#c8963e]">{state.pendingEvent.location}</div>
                  <h2 className="mt-0.5 text-sm font-semibold text-[#ecebe4]">{state.pendingEvent.title}</h2>
                  <p className="mt-1 text-xs text-[#9896a3]">{state.pendingEvent.body}</p>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {state.pendingEvent.choices.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onResolveEventChoice(c.id)}
                        className="flex min-h-[44px] flex-col items-start justify-center border border-[#262632] bg-[#18181f] px-3 py-1.5 text-left hover:border-[#d8d4c8]"
                      >
                        <span className="text-xs font-semibold text-[#ecebe4]">{c.label}</span>
                        <span className="text-[10px] text-[#9896a3]">{c.preview}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2">
              <h2 className="text-xs font-semibold text-[#ecebe4]">
                Timeline Feed · <span className="font-normal text-[#9896a3] tabular-nums">{filteredFeed.length} scenes</span>
              </h2>
              <div className="flex flex-wrap items-center gap-1">
                {regionEnabled && (
                  <>
                    {(['all', 'city'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setFeedScope(sc)}
                        className={`h-7 border px-2 text-[10px] font-semibold ${
                          feedScope === sc
                            ? 'border-[#c8963e] bg-[#211a10] text-[#d6a754]'
                            : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                        }`}
                      >
                        {sc === 'all' ? 'All Cities' : state.city.name}
                      </button>
                    ))}
                    <span className="mx-0.5 text-[#262632]">|</span>
                  </>
                )}
                {(['all', 'social', 'money', 'conflict', 'gang', 'law', 'news'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFeedFilter(cat)}
                    className={`h-7 border px-2 text-[10px] capitalize ${feedFilter === cat ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col divide-y divide-[#262632] border border-[#262632] bg-[#111115]">
              {filteredFeed.length === 0 ? (
                <p className="p-5 text-xs text-[#9896a3]">No matching entries yet. Hit + Next Turn to advance the city.</p>
              ) : (
                (() => {
                  const seenFeedKeys = new Map<string, number>();
                  return filteredFeed.map((e) => {
                    const count = seenFeedKeys.get(e.id) ?? 0;
                    seenFeedKeys.set(e.id, count + 1);
                    const renderKey = count === 0 ? e.id : `${e.id}_dup${count}`;
                    const speaker = e.speakerId ? npcById.get(e.speakerId) : undefined;
                    return (
                    <article key={renderKey} className={compact ? 'p-2.5' : 'p-3.5'}>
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
                            bandanaColor={speaker.gangId ? gangById.get(speaker.gangId)?.color ?? null : null}
                            shirtColor={speaker.shirtColor}
                            outfitStyle={speaker.outfitStyle}
                            gangAccessory={speaker.gangAccessory}
                            scars={speaker.scars}
                            traits={speaker.traits}
                            grudge={speaker.grudge}
                            stress={speaker.stress}
                            npcMood={speaker.mood}
                            lowHp={speaker.hp <= 30}
                            dead={!speaker.alive}
                            inPrison={speaker.inPrison}
                            size={36}
                            seed={speaker.id}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[#ecebe4]">{e.title}</span>
                            <span className="text-[10px] text-[#6c6a76] tabular-nums">
                              {formatDate(e.month, e.year)}
                              {regionEnabled && e.sectorKey ? ` · ${getSectorDisplayName(state, e.sectorKey)}` : ''} · {e.location}
                            </span>
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-[#9896a3]">{e.body}</p>
                          {e.quote && (
                            <p className="mt-1.5 text-xs italic text-[#d8d4c8]">
                              “{e.quote}”{e.speakerName ? <span className="not-italic text-[#6c6a76]"> — {e.speakerName}</span> : null}
                            </p>
                          )}
                          {e.deltas.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium tabular-nums">
                              {e.deltas.map((d, i) => (
                                <span key={`${renderKey}_${i}`} className={deltaClass(d.tone)}>
                                  {d.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                    );
                  });
                })()
              )}
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                onOpenRag();
                playSfx('click', state.settings.muted);
              }}
              className="flex w-full items-center justify-between border border-[#c8963e]/60 bg-[#1a150e] px-3.5 py-2.5 text-left hover:border-[#d6a754]"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-[#d6a754]">
                <Newspaper className="h-4 w-4" />
                Read Today&apos;s Front Page — The {state.city.name} Rag
              </span>
              <span className="text-[10px] text-[#9896a3] tabular-nums">
                Vol. {Math.max(1, state.timeline_year - 2005)} · #{state.turn + 1}
              </span>
            </button>
            <div className="flex flex-col divide-y divide-[#262632] border border-[#262632] bg-[#111115]">
              {visibleNewsWire.map((nw) => (
                <article key={nw.id} className="p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span
                      className={
                        nw.scope === 'local'
                          ? 'font-semibold text-[#d6a754] uppercase'
                          : nw.scope === 'regional'
                            ? 'font-semibold text-[#4fb477] uppercase'
                            : 'font-semibold text-[#6fa2d4] uppercase'
                      }
                    >
                      {nw.scope === 'local'
                        ? `${state.city.name} Wire`
                        : nw.scope === 'regional'
                          ? `Regional Wire${nw.sectorKey ? ` · ${getSectorDisplayName(state, nw.sectorKey)}` : ''}`
                          : 'World News'}
                    </span>
                    <span className="text-[#6c6a76] tabular-nums">{formatDate(nw.month, nw.year)}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-[#ecebe4]">{nw.headline}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#9896a3]">{nw.detail}</p>
                  <div className="mt-2 text-[10px] font-medium text-[#4fb477]">Active effect: {nw.effectTag}</div>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
