import {
  Award,
  Bomb,
  Crown,
  Flame,
  Layers,
  Orbit,
  Shield,
  Skull,
  Sparkles,
  Star,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  TIER_META,
  type AchievementDefinition,
  type AchievementUnlockEvent,
} from '../game/achievements';

export function AchievementIcon({
  icon,
  className = 'w-5 h-5',
}: {
  icon: AchievementDefinition['icon'];
  className?: string;
}) {
  switch (icon) {
    case 'flame':
      return <Flame className={className} />;
    case 'skull':
      return <Skull className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'target':
      return <Target className={className} />;
    case 'trophy':
      return <Trophy className={className} />;
    case 'shield':
      return <Shield className={className} />;
    case 'bomb':
      return <Bomb className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'crown':
      return <Crown className={className} />;
    case 'orbit':
      return <Orbit className={className} />;
    case 'star':
      return <Star className={className} />;
    default:
      return <Award className={className} />;
  }
}

export function AchievementToast({ event }: { event: AchievementUnlockEvent | null }) {
  if (!event) return null;
  const meta = TIER_META[event.tier];

  return (
    <div
      className="pointer-events-none fixed left-1/2 top-16 sm:top-20 z-40 -translate-x-1/2 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#070d1b]/95 shadow-2xl border animate-toast-in max-w-[92vw]"
      style={{
        borderColor: meta.border,
        boxShadow: `0 12px 32px rgba(0,0,0,0.55), 0 0 22px ${meta.bg}`,
      }}
      role="status"
      aria-live="polite"
    >
      <div
        className="flex items-center justify-center w-10 h-10 rounded-lg border shrink-0"
        style={{
          backgroundColor: meta.bg,
          borderColor: meta.border,
          color: meta.color,
        }}
      >
        <AchievementIcon icon={event.icon} className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className="text-[10px] font-bold uppercase tracking-[0.18em]"
            style={{ color: meta.color }}
          >
            {meta.label} Badge Unlocked
          </span>
        </div>
        <div className="font-display text-base font-bold text-white leading-tight truncate">
          {event.title}
        </div>
        <div className="text-[11px] text-slate-300/90 leading-snug truncate">
          {event.description}
        </div>
      </div>
    </div>
  );
}
