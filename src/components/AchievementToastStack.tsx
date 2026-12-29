import React, { useEffect, useState } from 'react';
import { Trophy, X } from 'lucide-react';
import type { AchievementDefinition } from '../game/achievements';

export interface AchievementToastItem {
  instanceId: string;
  achievement: AchievementDefinition;
}

interface AchievementToastStackProps {
  items: AchievementToastItem[];
  onDismiss: (instanceId: string) => void;
  onOpenDrawer: (achievement: AchievementDefinition) => void;
}

const SingleToast: React.FC<{
  item: AchievementToastItem;
  onDismiss: (instanceId: string) => void;
  onOpenDrawer: (achievement: AchievementDefinition) => void;
}> = ({ item, onDismiss, onOpenDrawer }) => {
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(() => {
      onDismiss(item.instanceId);
    }, 4200);
    return () => window.clearTimeout(t);
  }, [paused, item.instanceId, onDismiss]);

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto flex items-start gap-2.5 border border-[#c8963e] bg-[#141310]/96 p-2.5 shadow-[0_10px_28px_rgba(0,0,0,0.65)] backdrop-blur-sm transition-transform duration-150"
    >
      <button
        type="button"
        onClick={() => onOpenDrawer(item.achievement)}
        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
      >
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center border border-[#c8963e]/70 bg-[#211a10] text-[#d6a754]">
          <Trophy className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-medium text-[#d6a754]">Achievement Unlocked</div>
          <div className="truncate font-pixel text-xl leading-tight text-[#ecebe4]">
            {item.achievement.title}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-[#4fb477]">
            Perk: {item.achievement.perk.label}
          </div>
        </div>
      </button>
      <button
        type="button"
        onClick={() => onDismiss(item.instanceId)}
        aria-label={`Dismiss ${item.achievement.title} notification`}
        className="flex h-6 w-6 shrink-0 items-center justify-center text-[#9896a3] transition-colors hover:text-[#ecebe4]"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export const AchievementToastStack: React.FC<AchievementToastStackProps> = ({
  items,
  onDismiss,
  onOpenDrawer,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed top-14 right-3 left-3 z-[60] flex flex-col gap-2 sm:left-auto sm:w-[320px]"
      aria-live="polite"
    >
      {items.slice(0, 3).map((item) => (
        <SingleToast
          key={item.instanceId}
          item={item}
          onDismiss={onDismiss}
          onOpenDrawer={onOpenDrawer}
        />
      ))}
    </div>
  );
};
