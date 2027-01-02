import React, { useState } from 'react';
import { Award, Disc3, Flame, ShieldAlert, Video } from 'lucide-react';
import { MUSIC_RELEASE_CATALOG } from '../game/data';
import { getPlayerArtistName } from '../game/careers';
import {
  BEEF_STAGE_LABELS,
  buyoutDynamicLabel,
  computeAuthenticityReport,
  DEFAULT_COVER_RECIPE,
  dropPosthumousAlbum,
  escalateMusicBeef,
  generateProceduralSubgenre,
  getActiveSectorBias,
  getReleaseMeta,
  isMusicReduxActive,
  MIXTAPE_HOST_DJS,
  packageDeluxeEdition,
  recordMusicReduxRelease,
  resolveLabelShakedown,
  shootMusicVideo,
  signDynamicLabel,
  squashMusicBeef,
  SUBGENRE_MODIFIERS,
  SUBGENRE_SUFFIXES,
} from '../game/musicRedux';
import type {
  GameState,
  MusicCoverRecipe,
  MusicReleaseFormat,
  MusicSubgenreStyle,
} from '../game/types';
import { canUseTurnAction } from '../game/utils';
import { CoverArtCanvas } from './CoverArtCanvas';
import { CoverArtStudioModal } from './CoverArtStudioModal';
import { MusicImprintPanel } from './MusicImprintPanel';

interface MusicReduxHubPanelProps {
  state: GameState;
  onSetState: React.Dispatch<React.SetStateAction<GameState>>;
  onToast?: (msg: string) => void;
}

export const MusicReduxHubPanel: React.FC<MusicReduxHubPanelProps> = ({
  state,
  onSetState,
  onToast,
}) => {
  const [format, setFormat] = useState<MusicReleaseFormat>('mixtape');
  const [titleDraft, setTitleDraft] = useState('');
  const [style, setStyle] = useState<MusicSubgenreStyle>('street');
  const [hostDjId, setHostDjId] = useState('');
  const [withFeature, setWithFeature] = useState(false);
  const [violentLyrics, setViolentLyrics] = useState(false);
  const [dissTarget, setDissTarget] = useState('');
  const [customMod, setCustomMod] = useState<string>(SUBGENRE_MODIFIERS[0]);
  const [customSuffix, setCustomSuffix] = useState<string>(SUBGENRE_SUFFIXES[0]);
  const [useCustomSubgenre, setUseCustomSubgenre] = useState(false);
  const [coverModalOpen, setCoverModalOpen] = useState(false);
  const [coverDraft, setCoverDraft] = useState<MusicCoverRecipe>(
    () => state.musicRedux?.lastReleaseCoverDraft ?? DEFAULT_COVER_RECIPE
  );

  // Immediately render nothing when Music Redux plugin is disabled/hibernated
  if (!isMusicReduxActive(state)) return null;
  const rx = state.musicRedux;
  if (!rx) return null;

  const bias = getActiveSectorBias(state);
  const auth = computeAuthenticityReport(state, violentLyrics || Boolean(dissTarget));
  const alias = getPlayerArtistName(state);
  const customSub = generateProceduralSubgenre(bias.cityRoot, () => 0.5, {
    modifier: customMod,
    suffix: customSuffix,
  }).subgenre;
  const activeSubgenre = useCustomSubgenre ? customSub : bias.subgenre;

  const selectedDj = hostDjId ? MIXTAPE_HOST_DJS.find((d) => d.id === hostDjId) ?? null : null;
  const relCost = MUSIC_RELEASE_CATALOG[format].cost + (withFeature ? 110 : 0) + (selectedDj?.cost ?? 0);
  const canDrop = canUseTurnAction(state, 'music:release', 1) && !state.prison;
  const canShoot = canUseTurnAction(state, 'music:video', 1) && !state.prison;
  const releases = state.player.musicReleases ?? [];
  const activeBeefs = rx.beefs.filter((b) => !b.resolved);
  const npcRappers = rx.artistProfiles.filter((a) => a.alive && a.role === 'rapper').slice(0, 6);
  const estateCatalog = rx.estateCatalog ?? [];
  const hallOfFame = rx.hallOfFame ?? [];
  const posthumousCutsCount = rx.vault.filter((c) => c.isPosthumous).length;
  const activeEstateEst = estateCatalog
    .filter((e) => e.monthsLeft > 0)
    .reduce((s, e) => s + e.monthlyEstateRoyalty, 0);

  return (
    <div className="space-y-3 border-t border-[#7c5cbf]/40 pt-3">
      {rx.lastLegacyHandoffNote && (
        <div className="border border-[#d6a754]/60 bg-[#1a150d] px-2.5 py-1.5 text-[10px] text-[#e8c784]">
          {rx.lastLegacyHandoffNote}
        </div>
      )}

      {/* 1. Identity, Regional Sound & Authenticity */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-[10px]">
        <div className="border border-[#262632] bg-[#0a0a0c] p-2.5 space-y-0.5">
          <div className="text-[#9896a3]">Authenticity Check</div>
          <div className={`text-xs font-semibold tabular-nums ${auth.isCapRap ? 'text-[#d96363]' : 'text-[#4fb477]'}`}>
            {auth.label} · {auth.score}/100
          </div>
          <div className="text-[#6c6a76] truncate">{auth.reasons.slice(0, 2).join(' · ') || 'Clean slate'}</div>
        </div>
        <div className="border border-[#262632] bg-[#0a0a0c] p-2.5 space-y-0.5">
          <div className="text-[#9896a3]">Local Scene Bias</div>
          <div className="text-xs font-semibold text-[#d5c6f2] truncate">{bias.subgenre}</div>
          <div className="text-[#6c6a76] tabular-nums">
            Colonization {bias.colonizationPct}% · Sellout {rx.selloutLevel}%
          </div>
        </div>
        <div className="border border-[#262632] bg-[#0a0a0c] p-2.5 space-y-0.5">
          <div className="flex items-center justify-between text-[#9896a3]">
            <span>DA Lyrics Meter</span>
            <ShieldAlert className={`h-3 w-3 ${rx.daInvestigationMeter >= 60 ? 'text-[#d96363]' : 'text-[#6c6a76]'}`} />
          </div>
          <div className={`text-xs font-semibold tabular-nums ${rx.daInvestigationMeter >= 70 ? 'text-[#d96363]' : rx.daInvestigationMeter >= 35 ? 'text-[#d6a754]' : 'text-[#4fb477]'}`}>
            {rx.daInvestigationMeter}% RICO Risk
          </div>
          <div className="text-[#6c6a76] tabular-nums">
            Raids {rx.daRaidsCount} · Vault {rx.vault.length} cut{rx.vault.length === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* 2. Release Studio + Cover Art Preview */}
      <div className="border border-[#7c5cbf]/50 bg-[#14111d] p-3 space-y-2.5 text-[10px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-[#d5c6f2]">
            <Disc3 className="h-3.5 w-3.5" />
            <span>Music Redux Drop Studio</span>
          </div>
          <span className="text-[#9896a3] tabular-nums">{alias} · {activeSubgenre}</span>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <CoverArtCanvas
              recipe={coverDraft}
              title={titleDraft || 'Block Classic'}
              artistName={alias}
              subgenre={activeSubgenre}
              player={state.player}
              size={104}
            />
            <button
              type="button"
              onClick={() => setCoverModalOpen(true)}
              className="w-full border border-[#7c5cbf]/70 bg-[#231b35] px-2 py-1 text-[9px] font-semibold text-[#ecebe4] hover:border-[#d5c6f2] whitespace-nowrap"
            >
              Edit Cover
            </button>
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#262632] bg-[#0a0a0c]">
              {(['single', 'mixtape', 'ep', 'album'] as MusicReleaseFormat[]).map((fmt, idx) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`h-7 font-medium whitespace-nowrap ${idx > 0 ? 'border-l border-[#262632]' : ''} ${
                    format === fmt ? 'bg-[#231b35] text-[#ecebe4]' : 'text-[#9896a3]'
                  }`}
                >
                  {MUSIC_RELEASE_CATALOG[fmt].label} ${MUSIC_RELEASE_CATALOG[fmt].cost}
                </button>
              ))}
            </div>

            <input
              type="text"
              maxLength={32}
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="Project / track title (optional)"
              className="h-7 w-full border border-[#262632] bg-[#0a0a0c] px-2 text-[11px] text-[#ecebe4] focus:border-[#7c5cbf] focus:outline-none"
            />

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {([
                ['street', 'Street'],
                ['raw_roots', 'Raw Roots'],
                ['melodic_pop', 'Pop Pivot'],
                ['regional_wave', 'Wave'],
              ] as Array<[MusicSubgenreStyle, string]>).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStyle(id)}
                  className={`h-6 border px-1.5 font-medium ${
                    style === id
                      ? id === 'melodic_pop'
                        ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]'
                        : id === 'raw_roots'
                          ? 'border-[#4fb477] bg-[#132118] text-[#4fb477]'
                          : 'border-[#7c5cbf] bg-[#231b35] text-[#ecebe4]'
                      : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <select
                aria-label="Mixtape Host DJ"
                value={hostDjId}
                onChange={(e) => setHostDjId(e.target.value)}
                className="h-7 border border-[#262632] bg-[#0a0a0c] px-1.5 text-[10px] text-[#ecebe4]"
              >
                <option value="">No Host DJ</option>
                {MIXTAPE_HOST_DJS.map((dj) => (
                  <option key={dj.id} value={dj.id}>
                    {dj.name} (+${dj.cost} · +{dj.buzzBoost} buzz)
                  </option>
                ))}
              </select>

              <select
                aria-label="Diss target artist"
                value={dissTarget}
                onChange={(e) => setDissTarget(e.target.value)}
                className="h-7 border border-[#262632] bg-[#0a0a0c] px-1.5 text-[10px] text-[#ecebe4]"
              >
                <option value="">No Diss Target</option>
                {npcRappers.map((ap) => (
                  <option key={ap.id} value={`npc:${ap.stageName}`}>Diss {ap.stageName}</option>
                ))}
                {state.gangs
                  .filter((g) => g.isActive && g.id !== state.player.gangId)
                  .map((g) => (
                    <option key={g.id} value={`gang:${g.id}`}>Diss {g.tag} Camp</option>
                  ))}
              </select>
            </div>

            {/* Hybrid Subgenre Switcher */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUseCustomSubgenre((v) => !v)}
                className={`h-6 border px-2 text-[9px] font-semibold ${
                  useCustomSubgenre ? 'border-[#6fa2d4] bg-[#121c26] text-[#6fa2d4]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                }`}
              >
                {useCustomSubgenre ? 'Custom Hybrid ON' : `Native: ${bias.subgenre}`}
              </button>
              {useCustomSubgenre && (
                <>
                  <select
                    aria-label="Subgenre modifier"
                    value={customMod}
                    onChange={(e) => setCustomMod(e.target.value)}
                    className="h-6 border border-[#262632] bg-[#0a0a0c] px-1 text-[9px] text-[#ecebe4]"
                  >
                    {SUBGENRE_MODIFIERS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <select
                    aria-label="Subgenre suffix"
                    value={customSuffix}
                    onChange={(e) => setCustomSuffix(e.target.value)}
                    className="h-6 border border-[#262632] bg-[#0a0a0c] px-1 text-[9px] text-[#ecebe4]"
                  >
                    {SUBGENRE_SUFFIXES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </>
              )}
              <button
                type="button"
                onClick={() => setWithFeature((f) => !f)}
                className={`h-6 border px-2 text-[9px] ${withFeature ? 'border-[#d6a754] bg-[#211a10] text-[#d6a754]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
              >
                Feature +$110
              </button>
              <button
                type="button"
                onClick={() => setViolentLyrics((v) => !v)}
                className={`h-6 border px-2 text-[9px] ${violentLyrics ? 'border-[#d96363] bg-[#221213] text-[#e08282]' : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'}`}
              >
                Street Bars
              </button>
            </div>

            <button
              type="button"
              disabled={!canDrop}
              onClick={() => {
                const isGangDiss = dissTarget.startsWith('gang:');
                const isNpcDiss = dissTarget.startsWith('npc:');
                const res = recordMusicReduxRelease(state, {
                  format,
                  customTitle: titleDraft,
                  withFeature,
                  hostDjId: hostDjId || null,
                  style,
                  subgenre: activeSubgenre,
                  violentLyrics,
                  coverRecipe: coverDraft,
                  dissTargetGangId: isGangDiss ? dissTarget.slice(5) : null,
                  dissArtistName: isNpcDiss ? dissTarget.slice(4) : null,
                });
                onSetState(res.state);
                onToast?.(res.msg);
                if (res.ok) setTitleDraft('');
              }}
              className="h-8 w-full border border-[#7c5cbf] bg-[#231b35] text-[11px] font-semibold text-[#ecebe4] hover:border-[#d5c6f2] disabled:opacity-40"
            >
              {canDrop ? `Drop ${MUSIC_RELEASE_CATALOG[format].label} ($${relCost})` : 'Dropped (1/mo Done)'}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Discography Actions: Cover Thumbs, Vault Deluxe & Block Video Shoots */}
      {releases.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-semibold text-[#ecebe4]">Redux Discography, Deluxe &amp; Video Shoots</span>
            <span className="text-[#9896a3] tabular-nums">Vault: {rx.vault.length} cut{rx.vault.length === 1 ? '' : 's'}</span>
          </div>
          <div className="divide-y divide-[#262632] border border-[#262632] bg-[#0a0a0c]">
            {releases.slice(0, 4).map((rel) => {
              const meta = getReleaseMeta(state, rel.id);
              return (
                <div key={rel.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-[10px]">
                  <div className="flex items-center gap-2 min-w-0">
                    {meta && (
                      <CoverArtCanvas
                        recipe={meta.coverRecipe}
                        title={rel.title}
                        artistName={rel.artistName ?? alias}
                        subgenre={meta.subgenre}
                        player={state.player}
                        size={42}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#ecebe4]">{rel.title}</div>
                      <div className="truncate text-[9px] text-[#9896a3] tabular-nums">
                        {meta ? `${meta.subgenre} · Auth ${meta.authenticityScore}${meta.isCapRap ? ' (Cap)' : ''}` : rel.format.toUpperCase()}
                        {meta?.videoShoot ? ` · Video ${meta.videoShoot.multiplier}x` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      disabled={rx.vault.length < 2}
                      onClick={() => {
                        const res = packageDeluxeEdition(state, rel.id);
                        onSetState(res.state);
                        onToast?.(res.msg);
                      }}
                      className="h-6 border border-[#d6a754]/70 bg-[#211a10] px-1.5 text-[9px] font-semibold text-[#d6a754] disabled:opacity-35 whitespace-nowrap"
                    >
                      Deluxe $95
                    </button>
                    <button
                      type="button"
                      disabled={!canShoot}
                      onClick={() => {
                        const res = shootMusicVideo(state, rel.id, 'home_turf');
                        onSetState(res.state);
                        onToast?.(res.msg);
                      }}
                      className="flex h-6 items-center gap-1 border border-[#4fb477]/70 bg-[#132118] px-1.5 text-[9px] text-[#4fb477] disabled:opacity-35 whitespace-nowrap"
                    >
                      <Video className="h-2.5 w-2.5" /> Home $120
                    </button>
                    <button
                      type="button"
                      disabled={!canShoot}
                      onClick={() => {
                        const res = shootMusicVideo(state, rel.id, 'rival_hood');
                        onSetState(res.state);
                        onToast?.(res.msg);
                      }}
                      className="flex h-6 items-center gap-1 border border-[#b23a3a] bg-[#221213] px-1.5 text-[9px] text-[#e08282] disabled:opacity-35 whitespace-nowrap"
                    >
                      <Flame className="h-2.5 w-2.5" /> Rival $180
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Dynamic Procedural Labels & Predatory 360 Offers */}
      <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[10px]">
        <div className="font-semibold text-[#d6a754]">Era Labels &amp; Mogul Contracts</div>
        {rx.activeDynamicLabel ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold text-[#ecebe4]">
                  {rx.activeDynamicLabel.name} · Boss: {rx.activeDynamicLabel.bossName}
                </div>
                <div className="text-[#9896a3] tabular-nums">
                  {rx.activeDynamicLabel.archetype.replace('_', ' ')} · {rx.activeDynamicLabel.royaltyPct}% split
                  {rx.activeDynamicLabel.isPredatory360 ? ' · 360 DEAL' : ''} · {rx.activeDynamicLabel.releasesDelivered}/{rx.activeDynamicLabel.releasesRequired} drops
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = buyoutDynamicLabel(state);
                  onSetState(res.state);
                  onToast?.(res.msg);
                }}
                className="h-7 border border-[#b23a3a] bg-[#221213] px-2 font-semibold text-[#e08282] whitespace-nowrap"
              >
                Buy Out (${Math.max(250, rx.activeDynamicLabel.buyoutCost + Math.round(rx.activeDynamicLabel.advanceRemaining * 0.4))})
              </button>
            </div>
            {rx.activeDynamicLabel.activeShakedownAmount ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border border-[#d96363] bg-[#221213] px-2 py-1.5">
                <span className="text-[#e08282]">
                  Shakedown: {rx.activeDynamicLabel.bossName} demands ${rx.activeDynamicLabel.activeShakedownAmount}
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const res = resolveLabelShakedown(state, 'pay');
                      onSetState(res.state);
                      onToast?.(res.msg);
                    }}
                    className="h-6 border border-[#262632] bg-[#141419] px-2 text-[#ecebe4]"
                  >
                    Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const res = resolveLabelShakedown(state, 'refuse');
                      onSetState(res.state);
                      onToast?.(res.msg);
                    }}
                    className="h-6 border border-[#d96363] bg-[#361618] px-2 font-semibold text-[#ecebe4]"
                  >
                    Refuse (War)
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-1.5 md:grid-cols-3">
            {rx.dynamicLabelOffers.map((offer) => (
              <button
                key={offer.id}
                type="button"
                onClick={() => {
                  const res = signDynamicLabel(state, offer.id);
                  onSetState(res.state);
                  onToast?.(res.msg);
                }}
                className="flex flex-col items-start border border-[#262632] bg-[#111115] p-2 text-left hover:border-[#d6a754]"
              >
                <span className="font-semibold text-[#d6a754]">{offer.name}</span>
                <span className="text-[9px] text-[#9896a3]">
                  {offer.bossName} · {offer.archetype === 'hood_mogul' ? 'Hood Mogul' : offer.archetype === 'corporate_vulture' ? 'Corp Vulture' : 'Indie Backer'}
                </span>
                <span className="text-[#ecebe4] tabular-nums">
                  +${offer.advanceTotal} · {offer.royaltyPct}%{offer.isPredatory360 ? ' · 360' : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5. Shared Label / Imprint Manager (also shown in Crews tab) */}
      <MusicImprintPanel state={state} onSetState={onSetState} onToast={onToast} context="music" />

      {/* 6. Active Escalating Beefs & Label Wars */}
      {activeBeefs.length > 0 && (
        <div className="space-y-1.5 border border-[#b23a3a]/60 bg-[#181011] p-2.5 text-[10px]">
          <div className="font-semibold text-[#e08282]">Staged Beefs &amp; Label Wars</div>
          <div className="divide-y divide-[#262632]">
            {activeBeefs.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <div className="min-w-0">
                  <span className="font-semibold text-[#ecebe4]">{b.targetName}</span>
                  <span className="text-[#d96363]"> · {BEEF_STAGE_LABELS[b.stage]}</span>
                  <span className="text-[#9896a3] tabular-nums"> · Tier {b.intensity}/5</span>
                </div>
                <div className="flex gap-1.5">
                  {b.stage !== 'label_war' && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = escalateMusicBeef(state, b.id);
                        onSetState(res.state);
                        onToast?.(res.msg);
                      }}
                      className="h-6 border border-[#d96363] bg-[#2a1315] px-2 font-semibold text-[#e08282] whitespace-nowrap"
                    >
                      Escalate
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const res = squashMusicBeef(state, b.id);
                      onSetState(res.state);
                      onToast?.(res.msg);
                    }}
                    className="h-6 border border-[#262632] bg-[#141419] px-2 text-[#9896a3] hover:text-[#4fb477] whitespace-nowrap"
                  >
                    Squash $200
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6b. Estate Catalog & Posthumous Vault LP (Heir Legacy) */}
      {(estateCatalog.length > 0 || posthumousCutsCount > 0) && (
        <div className="space-y-1.5 border border-[#d6a754]/50 bg-[#14120c] p-2.5 text-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[#d6a754]">Estate Catalog &amp; Masters Vault</span>
              <span className="ml-2 text-[#9896a3] tabular-nums">
                +${activeEstateEst}/mo · {posthumousCutsCount} posthumous cut{posthumousCutsCount === 1 ? '' : 's'}
              </span>
            </div>
            {posthumousCutsCount >= 2 && (
              <button
                type="button"
                disabled={Boolean(state.prison)}
                onClick={() => {
                  const res = dropPosthumousAlbum(state);
                  onSetState(res.state);
                  onToast?.(res.msg);
                }}
                className="h-6 border border-[#d6a754] bg-[#2a2110] px-2 text-[9px] font-semibold text-[#f0d08a] hover:bg-[#382c15] disabled:opacity-40 whitespace-nowrap"
              >
                Drop Posthumous LP ($220)
              </button>
            )}
          </div>
          {estateCatalog.length > 0 && (
            <div className="divide-y divide-[#262632]">
              {estateCatalog.slice(0, 4).map((er) => (
                <div key={er.id} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#ecebe4]">{er.title}</span>
                    <span className="text-[#9896a3]"> · {er.artistName} (Gen {er.originGen}) · {er.format.toUpperCase()}</span>
                  </div>
                  <div className="text-right tabular-nums text-[#d6a754]">
                    {er.monthsLeft > 0 ? `$${er.monthlyEstateRoyalty}/mo · ${er.monthsLeft}m` : 'Archive'}
                    <span className="ml-2 text-[#6c6a76]">Earned ${er.totalEstateEarned}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 7. Whammies Trophy Case */}
      <div className="space-y-1.5 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[10px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-[#d6a754]">
            <Award className="h-3.5 w-3.5" />
            <span>The Whammies Trophy Case ({rx.whammyPlaques.length})</span>
          </div>
          <span className="text-[#9896a3]">Annual December Gala</span>
        </div>
        {rx.whammyPlaques.length === 0 ? (
          <div className="text-[#6c6a76]">Drop heat this year to compete in December across all 5 categories.</div>
        ) : (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#ecebe4] tabular-nums">
            {rx.whammyPlaques.slice(0, 8).map((pl) => (
              <span key={pl.id} className={pl.isLegacyPlaque ? 'text-[#c9b07a]' : 'text-[#d6a754]'}>
                {pl.year} · {pl.categoryLabel}
                {pl.isLegacyPlaque ? ` (Legacy G${pl.generation ?? '?'})` : ''}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 8. City Hall of Fame */}
      {hallOfFame.length > 0 && (
        <div className="space-y-1 border border-[#262632] bg-[#0a0a0c] p-2.5 text-[10px]">
          <div className="font-semibold text-[#d5c6f2]">City Hall of Fame ({hallOfFame.length})</div>
          <div className="divide-y divide-[#262632]">
            {hallOfFame.slice(0, 5).map((entry) => (
              <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-1 tabular-nums">
                <div className="min-w-0">
                  <span className="font-semibold text-[#ecebe4]">{entry.artistName}</span>
                  <span className="text-[#9896a3]"> · Gen {entry.generation} ({entry.year})</span>
                  {entry.imprintName ? <span className="text-[#d6a754]"> · {entry.imprintName}</span> : null}
                </div>
                <div className="text-[#6c6a76]">
                  {entry.plaquesCount} plaque{entry.plaquesCount === 1 ? '' : 's'} · ${entry.totalEarned}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <CoverArtStudioModal
        open={coverModalOpen}
        onClose={() => setCoverModalOpen(false)}
        recipe={coverDraft}
        onChange={setCoverDraft}
        title={titleDraft}
        artistName={alias}
        subgenre={activeSubgenre}
        player={state.player}
      />
    </div>
  );
};
