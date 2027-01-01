import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Baby,
  Briefcase,
  Building2,
  Car,
  ChefHat,
  Clock,
  Compass,
  Crosshair,
  Crown,
  Diamond,
  Disc3,
  Dumbbell,
  Flame,
  Globe,
  GraduationCap,
  Heart,
  Home,
  KeyRound,
  Lock,
  Megaphone,
  Music,
  Play,
  ShieldCheck,
  Star,
  Swords,
  Trophy,
  Users,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENT_CATALOG,
  type AchievementCategory,
  type AchievementIconId,
  type LifetimeProfile,
  computeActivePerks,
} from '../game/achievements';
import type { GameState } from '../game/types';

interface TrophyDrawerProps {
  open: boolean;
  initialCategory?: AchievementCategory | 'all';
  profile: LifetimeProfile;
  state: GameState;
  onClose: () => void;
  onTogglePerks: (enabled: boolean) => void;
  onReplayTutorial: () => void;
}

const CATEGORY_TABS: Array<{ id: AchievementCategory | 'all' | 'hall'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'hall', label: 'Hall of Fame' },
  { id: 'first', label: 'First Steps' },
  { id: 'career', label: 'Career' },
  { id: 'survival', label: 'Survival' },
  { id: 'hustle', label: 'Hustle' },
  { id: 'crew', label: 'Crew' },
  { id: 'legacy', label: 'Legacy' },
];

const renderAchievementIcon = (icon: AchievementIconId, unlocked: boolean) => {
  const cls = unlocked ? 'h-4 w-4 text-[#d6a754]' : 'h-4 w-4 text-[#6c6a76]';
  switch (icon) {
    case 'porch':
      return <Home className={cls} />;
    case 'calendar':
    case 'clock':
      return <Clock className={cls} />;
    case 'meal':
      return <Utensils className={cls} />;
    case 'briefcase':
      return <Briefcase className={cls} />;
    case 'heart':
    case 'ring':
      return <Heart className={cls} />;
    case 'crown':
      return <Crown className={cls} />;
    case 'mind':
      return <ShieldCheck className={cls} />;
    case 'bars':
      return <Lock className={cls} />;
    case 'cash':
    case 'vault':
      return <Wallet className={cls} />;
    case 'key':
      return <KeyRound className={cls} />;
    case 'building':
      return <Building2 className={cls} />;
    case 'diamond':
      return <Diamond className={cls} />;
    case 'crew':
    case 'bond':
      return <Users className={cls} />;
    case 'megaphone':
      return <Megaphone className={cls} />;
    case 'crosshair':
      return <Crosshair className={cls} />;
    case 'compass':
      return <Compass className={cls} />;
    case 'globe':
      return <Globe className={cls} />;
    case 'torch':
    case 'flame':
      return <Flame className={cls} />;
    case 'lineage':
      return <Trophy className={cls} />;
    case 'dumbbell':
      return <Dumbbell className={cls} />;
    case 'disc':
      return <Disc3 className={cls} />;
    case 'chef':
      return <ChefHat className={cls} />;
    case 'gloves':
      return <Swords className={cls} />;
    case 'car':
      return <Car className={cls} />;
    case 'boat':
      return <Anchor className={cls} />;
    case 'graduation':
      return <GraduationCap className={cls} />;
    case 'baby':
      return <Baby className={cls} />;
    case 'music':
      return <Music className={cls} />;
    case 'star':
      return <Star className={cls} />;
    default:
      return <Trophy className={cls} />;
  }
};

export const TrophyDrawer: React.FC<TrophyDrawerProps> = ({
  open,
  initialCategory = 'all',
  profile,
  state,
  onClose,
  onTogglePerks,
  onReplayTutorial,
}) => {
  const [category, setCategory] = useState<AchievementCategory | 'all' | 'hall'>(initialCategory);

  useEffect(() => {
    if (open) setCategory(initialCategory);
  }, [open, initialCategory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const unlockedCount = useMemo(
    () => ACHIEVEMENT_CATALOG.filter((a) => Boolean(profile.unlocked[a.id])).length,
    [profile.unlocked]
  );

  const activePerks = useMemo(
    () => computeActivePerks(profile.unlocked, profile.perksEnabled),
    [profile.unlocked, profile.perksEnabled]
  );

  const filtered = useMemo(() => {
    if (category === 'hall') return [];
    const base =
      category === 'all'
        ? ACHIEVEMENT_CATALOG
        : ACHIEVEMENT_CATALOG.filter((a) => a.category === category);
    return [...base].sort((a, b) => {
      const ua = profile.unlocked[a.id] ? 1 : 0;
      const ub = profile.unlocked[b.id] ? 1 : 0;
      if (ua !== ub) return ub - ua;
      return 0;
    });
  }, [category, profile.unlocked]);

  if (!open) return null;

  const pctDone = Math.round((unlockedCount / Math.max(1, ACHIEVEMENT_CATALOG.length)) * 100);

  return (
    <div className="fixed inset-0 z-[65] flex justify-end bg-black/70 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Trophies and perks">
      <div className="flex-1" onClick={onClose} />

      <aside className="safe-modal flex h-full w-full max-w-[430px] flex-col border-l border-[#262632] bg-[#111115] p-0 shadow-2xl">
        {/* Drawer Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#262632] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#c8963e]/70 bg-[#211a10] text-[#d6a754]">
              <Trophy className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-pixel text-2xl leading-none text-[#ecebe4]">Trophies &amp; Perks</h2>
              <div className="mt-0.5 text-[11px] text-[#9896a3] tabular-nums">
                {unlockedCount} / {ACHIEVEMENT_CATALOG.length} unlocked · {pctDone}%
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onReplayTutorial}
              className="flex h-8 items-center gap-1 border border-[#262632] bg-[#0a0a0c] px-2.5 text-[11px] text-[#d8d4c8] transition-colors hover:border-[#d6a754] hover:text-[#d6a754] whitespace-nowrap"
            >
              <Play className="h-3 w-3" />
              <span>Tutorial</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close trophies"
              className="flex h-8 w-8 items-center justify-center border border-[#262632] bg-[#0a0a0c] text-[#9896a3] transition-colors hover:border-[#d8d4c8] hover:text-[#ecebe4]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Overall Completion Bar + Perk Toggle */}
        <div className="shrink-0 space-y-3 border-b border-[#262632] bg-[#0d0d11] px-4 py-3">
          <div className="h-1.5 w-full overflow-hidden bg-[#1e1e26]">
            <div
              className="h-full bg-[#d6a754] transition-all duration-200"
              style={{ width: `${pctDone}%` }}
            />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#ecebe4]">Lifetime Run Perks</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#9896a3]">
                {!profile.perksEnabled
                  ? 'Perks paused for pure classic starting stats.'
                  : activePerks.summaryLabels.length > 0
                    ? activePerks.summaryLabels.join(' · ')
                    : 'Unlock trophies to stack small capped run bonuses.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={profile.perksEnabled}
              onClick={() => onTogglePerks(!profile.perksEnabled)}
              className={`h-8 shrink-0 border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                profile.perksEnabled
                  ? 'border-[#2e8b57] bg-[#132018] text-[#4fb477]'
                  : 'border-[#262632] bg-[#0a0a0c] text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              {profile.perksEnabled ? 'Perks On' : 'Perks Off'}
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#262632] bg-[#0a0a0c] px-3 py-2">
          {CATEGORY_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setCategory(t.id)}
              className={`h-7 shrink-0 border px-2.5 text-[11px] transition-colors whitespace-nowrap ${
                category === t.id
                  ? 'border-[#d6a754] bg-[#211a10] font-semibold text-[#ecebe4]'
                  : 'border-[#262632] bg-[#111115] text-[#9896a3] hover:text-[#ecebe4]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Achievement Rows / Hall of Fame */}
        <div className="touch-scroll flex-1 divide-y divide-[#1e1e26] overflow-y-auto px-4 py-1">
          {category === 'hall' ? (
            (profile.hallOfFame ?? []).length === 0 ? (
              <div className="py-10 text-center text-xs text-[#9896a3]">
                No retired victories archived yet. Unlock any Victory Path under Self → Profile to enshrine a run here.
              </div>
            ) : (
              (profile.hallOfFame ?? []).map((entry) => (
                <div key={entry.id} className="space-y-1 py-3 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold text-[#ecebe4]">{entry.name}</span>
                    <span className="shrink-0 text-[10px] font-semibold text-[#d6a754] tabular-nums">
                      {entry.legacyScore.toLocaleString()} pts
                    </span>
                  </div>
                  <div className="text-[11px] text-[#4fb477]">{entry.pathTitle}</div>
                  <div className="text-[10px] text-[#9896a3] tabular-nums">
                    {entry.cityName} · {entry.year} · Age {entry.ageYears} · Gen {entry.generation}
                  </div>
                  <div className="text-[10px] text-[#6c6a76] tabular-nums">
                    Net Worth ${entry.netWorth.toLocaleString()} · {entry.homeCount}/9 homes · {entry.propertiesCount} props · {entry.clout} clout
                  </div>
                </div>
              ))
            )
          ) : (
          filtered.map((ach) => {
            const record = profile.unlocked[ach.id];
            const isUnlocked = Boolean(record);
            const rawProgress = ach.progress(state, profile);
            const clamped = Math.min(ach.goal, Math.max(0, rawProgress));
            const barPct = isUnlocked ? 100 : Math.round((clamped / Math.max(1, ach.goal)) * 100);
            const fmtVal = (n: number) =>
              ach.unit === '$' ? `$${n.toLocaleString()}` : ach.unit === 'm' ? `${n}m` : String(n);

            return (
              <div key={ach.id} className="flex items-start gap-3 py-3">
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center border ${
                    isUnlocked
                      ? 'border-[#c8963e]/70 bg-[#211a10]'
                      : 'border-[#262632] bg-[#0a0a0c]'
                  }`}
                >
                  {renderAchievementIcon(ach.icon, isUnlocked)}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`truncate text-xs font-semibold ${
                        isUnlocked ? 'text-[#ecebe4]' : 'text-[#c4c1b8]'
                      }`}
                    >
                      {ach.title}
                    </span>
                    <span
                      className={`shrink-0 text-[10px] tabular-nums whitespace-nowrap ${
                        isUnlocked ? 'text-[#4fb477]' : 'text-[#9896a3]'
                      }`}
                    >
                      {isUnlocked ? 'Unlocked' : `${fmtVal(clamped)} / ${fmtVal(ach.goal)}`}
                    </span>
                  </div>

                  <p className="mt-0.5 text-[11px] leading-snug text-[#9896a3]">{ach.description}</p>

                  {!isUnlocked && (
                    <div className="mt-1.5 h-1 w-full overflow-hidden bg-[#1e1e26]">
                      <div
                        className="h-full bg-[#6fa2d4] transition-all duration-200"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  )}

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                    <span className={isUnlocked ? 'text-[#d6a754]' : 'text-[#6c6a76]'}>
                      Perk: {ach.perk.label}
                    </span>
                    {record && (
                      <>
                        <span className="text-[#4a4854]">·</span>
                        <span className="text-[#6c6a76] tabular-nums">
                          {record.byName} · {record.year}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })
          )}
        </div>
      </aside>
    </div>
  );
};
