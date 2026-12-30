export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'prismatic';

export interface CareerStats {
  totalBricksBroken: number;
  bossesDefeated: number;
  laserKills: number;
  powerSmashes: number;
  bumperHits: number;
  explosionsTriggered: number;
  bestCombo: number;
  highestStage: number;
  totalScore: number;
  bestRunScore: number;
  powerUpsCollected: number;
  maxPowerUpsInRun: number;
  stagesCleared: number;
  flawlessClears: number;
  gamesPlayed: number;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  tier: AchievementTier;
  icon: 'flame' | 'skull' | 'zap' | 'sparkles' | 'target' | 'trophy' | 'shield' | 'bomb' | 'layers' | 'crown' | 'orbit' | 'star';
  target: number;
  progress: (stats: CareerStats) => number;
}

export interface AchievementUnlockEvent {
  id: string;
  title: string;
  description: string;
  tier: AchievementTier;
  icon: AchievementDefinition['icon'];
  unlockedAt: string;
}

export interface AchievementStore {
  stats: CareerStats;
  unlocked: Record<string, string>; // id -> ISO date string
}

export const EMPTY_STATS: CareerStats = {
  totalBricksBroken: 0,
  bossesDefeated: 0,
  laserKills: 0,
  powerSmashes: 0,
  bumperHits: 0,
  explosionsTriggered: 0,
  bestCombo: 0,
  highestStage: 1,
  totalScore: 0,
  bestRunScore: 0,
  powerUpsCollected: 0,
  maxPowerUpsInRun: 0,
  stagesCleared: 0,
  flawlessClears: 0,
  gamesPlayed: 0,
};

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first_shatter',
    title: 'First Shatter',
    description: 'Destroy your very first prism brick.',
    tier: 'bronze',
    icon: 'sparkles',
    target: 1,
    progress: (s) => s.totalBricksBroken,
  },
  {
    id: 'brick_breaker_100',
    title: 'Prism Crusher',
    description: 'Smash 100 bricks across all runs.',
    tier: 'silver',
    icon: 'layers',
    target: 100,
    progress: (s) => s.totalBricksBroken,
  },
  {
    id: 'combo_master',
    title: 'Combo Master',
    description: 'Chain a 20x combo without dropping.',
    tier: 'gold',
    icon: 'flame',
    target: 20,
    progress: (s) => s.bestCombo,
  },
  {
    id: 'overdrive_legend',
    title: 'Overdrive Legend',
    description: 'Reach a blistering 35x combo streak.',
    tier: 'prismatic',
    icon: 'crown',
    target: 35,
    progress: (s) => s.bestCombo,
  },
  {
    id: 'boss_hunter',
    title: 'Boss Hunter',
    description: 'Defeat a Sentinel Boss on Stage 5+.',
    tier: 'gold',
    icon: 'skull',
    target: 1,
    progress: (s) => s.bossesDefeated,
  },
  {
    id: 'laser_specialist',
    title: 'Laser Specialist',
    description: 'Destroy 25 bricks using Twin Lasers.',
    tier: 'silver',
    icon: 'zap',
    target: 25,
    progress: (s) => s.laserKills,
  },
  {
    id: 'shockwave_striker',
    title: 'Shockwave Striker',
    description: 'Land 15 Dash Power Smashes.',
    tier: 'silver',
    icon: 'target',
    target: 15,
    progress: (s) => s.powerSmashes,
  },
  {
    id: 'bumper_virtuoso',
    title: 'Bumper Virtuoso',
    description: 'Trigger 40 gravity bumper ricochets.',
    tier: 'silver',
    icon: 'orbit',
    target: 40,
    progress: (s) => s.bumperHits,
  },
  {
    id: 'chain_demolition',
    title: 'Chain Demolition',
    description: 'Detonate 15 explosive bricks.',
    tier: 'silver',
    icon: 'bomb',
    target: 15,
    progress: (s) => s.explosionsTriggered,
  },
  {
    id: 'untouchable',
    title: 'Untouchable',
    description: 'Clear a stage without losing a life.',
    tier: 'gold',
    icon: 'shield',
    target: 1,
    progress: (s) => s.flawlessClears,
  },
  {
    id: 'orbital_storm',
    title: 'Power Hoarder',
    description: 'Collect 8 power-ups in a single run.',
    tier: 'gold',
    icon: 'star',
    target: 8,
    progress: (s) => s.maxPowerUpsInRun,
  },
  {
    id: 'neon_titan',
    title: 'Neon Titan',
    description: 'Score 50,000+ points in a single run.',
    tier: 'prismatic',
    icon: 'trophy',
    target: 50000,
    progress: (s) => s.bestRunScore,
  },
];

export const TIER_META: Record<
  AchievementTier,
  { label: string; color: string; border: string; bg: string }
> = {
  bronze: {
    label: 'Bronze',
    color: '#fdba74',
    border: 'rgba(251, 146, 60, 0.5)',
    bg: 'rgba(124, 45, 18, 0.28)',
  },
  silver: {
    label: 'Silver',
    color: '#e2e8f0',
    border: 'rgba(203, 213, 225, 0.55)',
    bg: 'rgba(51, 65, 85, 0.36)',
  },
  gold: {
    label: 'Gold',
    color: '#fde047',
    border: 'rgba(250, 204, 21, 0.6)',
    bg: 'rgba(113, 63, 18, 0.32)',
  },
  prismatic: {
    label: 'Prismatic',
    color: '#67e8f9',
    border: 'rgba(34, 211, 238, 0.68)',
    bg: 'rgba(14, 116, 144, 0.32)',
  },
};

/**
 * Pure evaluator: checks every achievement against updated stats and returns newly unlocked events.
 */
export function evaluateNewUnlocks(
  stats: CareerStats,
  alreadyUnlocked: Record<string, string>,
  nowIso?: string,
): { unlocked: Record<string, string>; newlyUnlocked: AchievementUnlockEvent[] } {
  const nextUnlocked: Record<string, string> = { ...alreadyUnlocked };
  const newlyUnlocked: AchievementUnlockEvent[] = [];
  const timestamp = nowIso || new Date().toISOString();

  for (const def of ACHIEVEMENTS) {
    if (nextUnlocked[def.id]) continue;
    if (def.progress(stats) >= def.target) {
      nextUnlocked[def.id] = timestamp;
      newlyUnlocked.push({
        id: def.id,
        title: def.title,
        description: def.description,
        tier: def.tier,
        icon: def.icon,
        unlockedAt: timestamp,
      });
    }
  }

  return { unlocked: nextUnlocked, newlyUnlocked };
}

const STORE_KEY = 'prism_break_achievements_v1';

export function createEmptyStore(): AchievementStore {
  return {
    stats: { ...EMPTY_STATS },
    unlocked: {},
  };
}

export function loadAchievementStore(): AchievementStore {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw) as Partial<AchievementStore>;
    return {
      stats: { ...EMPTY_STATS, ...(parsed.stats ?? {}) },
      unlocked: parsed.unlocked && typeof parsed.unlocked === 'object' ? { ...parsed.unlocked } : {},
    };
  } catch {
    return createEmptyStore();
  }
}

export function saveAchievementStore(store: AchievementStore): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors in private mode
  }
}
