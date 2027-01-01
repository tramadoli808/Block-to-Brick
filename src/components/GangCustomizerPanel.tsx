import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Copy, Dices, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  GANG_COLOR_SWATCHES,
  GANG_INITIATION_OPTIONS,
  GANG_PATTERN_OPTIONS,
  buildPaletteFromColors,
  generateProceduralGangs,
  normalizeHexColor,
} from '../game/customPacks';
import { DEFAULT_GANGS } from '../game/data';
import { generateHeritage, nameFromHeritage } from '../game/heritage';
import { createRng, pick } from '../game/utils';
import type { Gang } from '../game/types';

interface GangCustomizerPanelProps {
  gangs: Gang[];
  onChange: (nextGangs: Gang[]) => void;
  onSaveAsDefaultPack?: (gangs: Gang[]) => void;
  onOpenPackSettings?: () => void;
  compact?: boolean;
}

const VIBE_POOL = [
  'Midnight corners, quiet corners, heavy iron.',
  'High-margin strip storefronts and flash drops.',
  'Docks, freight gates, and toll collectors.',
  'Studio fronts, loud whips, fast money.',
  'Old-school block discipline and tight ranks.',
  'Cutthroat ambush runners watching the overpass.',
];

export const GangCustomizerPanel: React.FC<GangCustomizerPanelProps> = ({
  gangs,
  onChange,
  onSaveAsDefaultPack,
  onOpenPackSettings,
  compact = false,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(gangs[0]?.id ?? null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const noteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
    };
  }, []);

  const flashNote = (msg: string) => {
    setSavedNote(msg);
    if (noteTimerRef.current !== null) window.clearTimeout(noteTimerRef.current);
    noteTimerRef.current = window.setTimeout(() => {
      setSavedNote((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const updateGang = (idx: number, updater: (g: Gang) => Gang) => {
    onChange(gangs.map((g, i) => (i === idx ? updater(g) : g)));
  };

  const handleColorChange = (idx: number, primaryHex: string, explicitAccent?: string | null) => {
    const cleanPrimary = normalizeHexColor(primaryHex, '#7c5cbf');
    updateGang(idx, (g) => {
      const tagStyle = g.palette?.tagStyle ?? 'solid';
      const nextAccent =
        explicitAccent === null
          ? undefined
          : explicitAccent !== undefined
            ? normalizeHexColor(explicitAccent, cleanPrimary)
            : g.palette?.accent;
      return {
        ...g,
        color: cleanPrimary,
        palette: buildPaletteFromColors(cleanPrimary, tagStyle, nextAccent),
      };
    });
  };

  const handleRollLeader = (idx: number) => {
    const rng = createRng(Date.now() + idx * 71);
    const h = generateHeritage(rng);
    const person = nameFromHeritage(h, rng, rng() < 0.78 ? 'man' : 'woman');
    updateGang(idx, (g) => ({ ...g, leaderName: person.name }));
  };

  const handleAddGang = () => {
    if (gangs.length >= 12) return;
    const rng = createRng(Date.now() + gangs.length * 131);
    const usedColors = new Set(gangs.map((g) => g.color.toLowerCase()));
    const nextColor =
      GANG_COLOR_SWATCHES.find((c) => !usedColors.has(c.toLowerCase())) ??
      GANG_COLOR_SWATCHES[gangs.length % GANG_COLOR_SWATCHES.length];
    let n = gangs.length + 1;
    while (gangs.some((g) => g.id === `g${n}`)) n++;
    const newId = `g${n}`;
    const leader = nameFromHeritage(generateHeritage(rng), rng, rng() < 0.75 ? 'man' : 'woman').name;
    const defaultNames = ['Iron Block', 'Velvet Row', 'Ashen Circle', 'South Basin', 'Kilo Syndicate', 'Redline Crew'];
    const baseName = defaultNames[(gangs.length) % defaultNames.length];
    const tag = baseName
      .split(/\s+/)
      .map((w) => w[0] ?? '')
      .join('')
      .toUpperCase()
      .slice(0, 3) || `G${n}`;

    const created: Gang = {
      id: newId,
      name: baseName,
      tag: `${tag}${n > 6 ? n : ''}`.slice(0, 4),
      vibe: pick(VIBE_POOL, rng),
      color: nextColor,
      pattern: GANG_PATTERN_OPTIONS[gangs.length % GANG_PATTERN_OPTIONS.length].id,
      initiationType: GANG_INITIATION_OPTIONS[gangs.length % GANG_INITIATION_OPTIONS.length].id,
      strength: 45 + Math.floor(rng() * 25),
      treasury: 1800 + Math.floor(rng() * 1400),
      aggression: Number((0.45 + rng() * 0.35).toFixed(2)),
      cohesion: 0.78,
      relations: {},
      heat: 14,
      relation: 0,
      grudge: 'none',
      lastMove: 'Claiming corner blocks.',
      leaderName: leader,
      shotCallerTurnsDown: 0,
      isActive: true,
      palette: buildPaletteFromColors(nextColor, 'solid'),
    };
    onChange([...gangs, created]);
    setExpandedId(newId);
  };

  const handleDuplicateGang = (idx: number) => {
    if (gangs.length >= 12) return;
    const src = gangs[idx];
    const rng = createRng(Date.now() + idx * 43);
    let n = gangs.length + 1;
    while (gangs.some((g) => g.id === `g${n}`)) n++;
    const newId = `g${n}`;
    const usedColors = new Set(gangs.map((g) => g.color.toLowerCase()));
    const nextColor =
      GANG_COLOR_SWATCHES.find((c) => !usedColors.has(c.toLowerCase())) ??
      GANG_COLOR_SWATCHES[(idx + 3) % GANG_COLOR_SWATCHES.length];
    const copy: Gang = {
      ...src,
      id: newId,
      name: `${src.name.slice(0, 20)} II`,
      tag: `${src.tag.slice(0, 2)}${n}`.slice(0, 4),
      color: nextColor,
      leaderName: nameFromHeritage(generateHeritage(rng), rng, 'man').name,
      palette: buildPaletteFromColors(nextColor, src.palette?.tagStyle ?? 'solid'),
    };
    onChange([...gangs, copy]);
    setExpandedId(newId);
  };

  const handleRemoveGang = (idx: number) => {
    if (gangs.length <= 1) return;
    const targetId = gangs[idx]?.id;
    const next = gangs.filter((_, i) => i !== idx);
    onChange(next);
    if (expandedId === targetId) setExpandedId(next[0]?.id ?? null);
  };

  const handleResetDefaults = () => {
    const rng = createRng(Date.now());
    const defaults: Gang[] = DEFAULT_GANGS.map((g, i) => ({
      ...g,
      strength: 44 + Math.floor(rng() * 30),
      treasury: 2000,
      aggression: 0.55,
      cohesion: 0.8,
      relations: {},
      heat: 14,
      relation: i === 2 ? 14 : i === 3 ? -18 : 0,
      grudge: i === 3 ? 'beef' : 'none',
      lastMove: 'Holding blocks steady.',
      leaderName: nameFromHeritage(generateHeritage(rng), rng, rng() < 0.78 ? 'man' : 'woman').name,
      shotCallerTurnsDown: 0,
      isActive: true,
      palette: buildPaletteFromColors(g.color, 'solid'),
    }));
    onChange(defaults);
    setExpandedId(defaults[0]?.id ?? null);
    flashNote('Reset to 6 default crews.');
  };

  const handleRandomizeAll = () => {
    const rng = createRng(Date.now());
    const rolled = generateProceduralGangs(rng, () =>
      nameFromHeritage(generateHeritage(rng), rng, rng() < 0.78 ? 'man' : 'woman').name
    );
    onChange(rolled);
    setExpandedId(rolled[0]?.id ?? null);
    flashNote(`Rolled ${rolled.length} random crews from Gang Pool.`);
  };

  return (
    <div className="space-y-2.5 border border-[#262632] bg-[#0a0a0c] p-3">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262632] pb-2.5">
        <div>
          <div className="text-xs font-semibold text-[#ecebe4]">
            City Gangs ({gangs.length}/12)
          </div>
          <div className="text-[10px] text-[#9896a3]">
            Customize tags, turf colors, patterns, initiation rules, aggression &amp; leaders.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddGang}
            disabled={gangs.length >= 12}
            className="flex h-8 items-center gap-1 border border-[#2e8b57] bg-[#121e17] px-2.5 text-[10px] font-semibold text-[#9be0b7] hover:bg-[#192c21] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" /> Add Crew
          </button>
          <button
            type="button"
            onClick={handleRandomizeAll}
            className="flex h-8 items-center gap-1 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d8d4c8]"
            title="Randomize gang names, colors, and leaders"
          >
            <Dices className="h-3 w-3 text-[#c8963e]" /> Randomize
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex h-8 items-center gap-1 border border-[#262632] bg-[#111115] px-2 text-[10px] text-[#9896a3] hover:text-[#ecebe4]"
          >
            <RotateCcw className="h-3 w-3" /> Default 6
          </button>
          {onSaveAsDefaultPack && (
            <button
              type="button"
              onClick={() => {
                onSaveAsDefaultPack(gangs);
                flashNote('Saved roster to Custom Pack!');
              }}
              className="flex h-8 items-center gap-1 border border-[#4a7ba7] bg-[#141d26] px-2.5 text-[10px] font-semibold text-[#cfe4f7] hover:border-[#7fb1de]"
            >
              <Save className="h-3 w-3" /> Save Default
            </button>
          )}
          {onOpenPackSettings && (
            <button
              type="button"
              onClick={onOpenPackSettings}
              className="h-8 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#c8963e] hover:border-[#c8963e]"
            >
              Export / Import Packs
            </button>
          )}
        </div>
      </div>

      {savedNote && (
        <div className="border border-[#2e8b57] bg-[#101c15] px-2.5 py-1 text-[10px] text-[#7ed6a1]">
          {savedNote}
        </div>
      )}

      {/* Gang Cards */}
      <div className={`space-y-2 ${compact ? 'max-h-[380px] overflow-y-auto pr-1' : ''}`}>
        {gangs.map((g, idx) => {
          const isOpen = expandedId === g.id;
          const accent = g.palette?.accent ?? g.color;
          const aggrPct = Math.round((g.aggression ?? 0.55) * 100);
          return (
            <div
              key={g.id}
              className="border bg-[#111115] transition-colors"
              style={{ borderColor: isOpen ? g.color : '#262632' }}
            >
              {/* Summary Bar */}
              <div className="flex items-center gap-2 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : g.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  {isOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#9896a3]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9896a3]" />
                  )}
                  <span
                    className="h-5 w-5 shrink-0 border-2"
                    style={{ backgroundColor: g.color, borderColor: accent }}
                    title={`Primary ${g.color} / Trim ${accent}`}
                  />
                  <span className="truncate text-xs font-semibold text-[#ecebe4]">{g.name || 'Unnamed Crew'}</span>
                  <span
                    className="shrink-0 border px-1.5 py-0.5 font-mono text-[10px] font-bold"
                    style={{ borderColor: accent, color: '#ecebe4', backgroundColor: '#18181f' }}
                  >
                    {g.tag || 'TAG'}
                  </span>
                </button>
                <div className="hidden items-center gap-2 text-[10px] text-[#9896a3] sm:flex">
                  <span>{g.pattern}</span>
                  <span>·</span>
                  <span>{aggrPct}% aggr</span>
                  {g.leaderName && (
                    <>
                      <span>·</span>
                      <span className="max-w-[110px] truncate text-[#d8d4c8]">{g.leaderName}</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleDuplicateGang(idx)}
                  disabled={gangs.length >= 12}
                  title="Duplicate crew"
                  className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4] disabled:opacity-30"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRemoveGang(idx)}
                  disabled={gangs.length <= 1}
                  title="Remove crew"
                  className="flex h-7 w-7 shrink-0 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:border-[#b23a3a] hover:text-[#f0a3a3] disabled:opacity-30"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>

              {/* Expanded Editor */}
              {isOpen && (
                <div className="space-y-3 border-t border-[#262632] bg-[#0d0d11] p-3 text-xs">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                    <div className="space-y-1 sm:col-span-6">
                      <label className="text-[10px] text-[#9896a3]">Crew Name</label>
                      <input
                        value={g.name}
                        maxLength={28}
                        onChange={(e) => updateGang(idx, (x) => ({ ...x, name: e.target.value }))}
                        className="h-9 w-full border border-[#262632] bg-[#0a0a0c] px-2.5 text-xs text-[#ecebe4]"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[10px] text-[#9896a3]">Tag (2-4)</label>
                      <input
                        value={g.tag}
                        maxLength={4}
                        onChange={(e) =>
                          updateGang(idx, (x) => ({
                            ...x,
                            tag: e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase(),
                          }))
                        }
                        className="h-9 w-full border border-[#262632] bg-[#0a0a0c] px-2 text-center font-mono text-xs font-bold text-[#ecebe4]"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-4">
                      <label className="text-[10px] text-[#9896a3]">Shotcaller / Leader</label>
                      <div className="flex gap-1">
                        <input
                          value={g.leaderName ?? ''}
                          maxLength={28}
                          placeholder="Auto-rolled"
                          onChange={(e) => updateGang(idx, (x) => ({ ...x, leaderName: e.target.value }))}
                          className="h-9 min-w-0 flex-1 border border-[#262632] bg-[#0a0a0c] px-2 text-xs text-[#ecebe4]"
                        />
                        <button
                          type="button"
                          onClick={() => handleRollLeader(idx)}
                          className="h-9 shrink-0 border border-[#262632] bg-[#18181f] px-2 text-[10px] text-[#d8d4c8] hover:border-[#d8d4c8]"
                        >
                          Roll
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Colors & Swatches */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-[#9896a3]">
                        <span>Primary Turf Color</span>
                        <span className="font-mono text-[#d8d4c8]">{g.color}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="color"
                          value={normalizeHexColor(g.color, '#7c5cbf')}
                          onChange={(e) => handleColorChange(idx, e.target.value)}
                          aria-label={`${g.name} primary color`}
                          className="h-7 w-9 cursor-pointer border border-[#262632] bg-[#0a0a0c] p-0.5"
                        />
                        {GANG_COLOR_SWATCHES.map((sw) => (
                          <button
                            key={sw}
                            type="button"
                            onClick={() => handleColorChange(idx, sw)}
                            style={{ backgroundColor: sw }}
                            className={`h-6 w-6 border ${
                              g.color.toLowerCase() === sw.toLowerCase()
                                ? 'border-[#ecebe4] ring-1 ring-[#ecebe4]'
                                : 'border-[#262632] opacity-80 hover:opacity-100'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-[#9896a3]">
                        <span>Trim / Accent Color</span>
                        <button
                          type="button"
                          onClick={() => handleColorChange(idx, g.color, null)}
                          className="text-[10px] text-[#6fa2d4] hover:underline"
                        >
                          Auto Trim
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={normalizeHexColor(accent, g.color)}
                          onChange={(e) => handleColorChange(idx, g.color, e.target.value)}
                          aria-label={`${g.name} accent color`}
                          className="h-7 w-9 cursor-pointer border border-[#262632] bg-[#0a0a0c] p-0.5"
                        />
                        <span className="font-mono text-[10px] text-[#d8d4c8]">{accent}</span>
                        <div
                          className="ml-auto flex h-7 items-center border-2 px-2 text-[10px] font-bold text-[#ecebe4]"
                          style={{
                            backgroundColor: `${g.color}33`,
                            borderColor: accent,
                          }}
                        >
                          {g.tag || 'TURF'} PREVIEW
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pattern, Initiation, Aggression */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <span className="text-[10px] text-[#9896a3]">Turf Pattern</span>
                      <div className="grid grid-cols-3 gap-1">
                        {GANG_PATTERN_OPTIONS.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => updateGang(idx, (x) => ({ ...x, pattern: p.id }))}
                            className={`h-7 border text-[10px] ${
                              g.pattern === p.id
                                ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-[#9896a3]">Initiation Rule</span>
                      <div className="grid grid-cols-2 gap-1">
                        {GANG_INITIATION_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateGang(idx, (x) => ({ ...x, initiationType: opt.id }))}
                            className={`h-7 border text-[10px] ${
                              g.initiationType === opt.id
                                ? 'border-[#d8d4c8] bg-[#18181f] text-[#ecebe4]'
                                : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-[#9896a3]">
                        <span>Aggression</span>
                        <span className="tabular-nums text-[#ecebe4]">{aggrPct}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={95}
                        step={5}
                        value={aggrPct}
                        onChange={(e) =>
                          updateGang(idx, (x) => ({ ...x, aggression: Number(e.target.value) / 100 }))
                        }
                        className="mt-2 w-full accent-[#b83a44]"
                      />
                      <div className="flex justify-between text-[9px] text-[#6c6a76]">
                        <span>Low-key</span>
                        <span>Ruthless</span>
                      </div>
                    </div>
                  </div>

                  {/* Vibe */}
                  <div className="space-y-1">
                    <label className="text-[10px] text-[#9896a3]">Crew Vibe / Motto</label>
                    <input
                      value={g.vibe}
                      maxLength={90}
                      onChange={(e) => updateGang(idx, (x) => ({ ...x, vibe: e.target.value }))}
                      className="h-8 w-full border border-[#262632] bg-[#0a0a0c] px-2.5 text-[11px] text-[#d8d4c8]"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
