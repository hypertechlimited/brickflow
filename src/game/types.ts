export type GamePhase = 'title' | 'playing' | 'paused' | 'stage_clear' | 'gameover';

export type GameMode = 'arcade' | 'daily';

export type BrickKind = 'standard' | 'armored' | 'explosive' | 'prism';

export type PowerUpKind = 'multi' | 'laser' | 'wide' | 'shield' | 'nova' | 'slow';

export type BossKind = 'aegis' | 'hyperion';

export type BossAttackPhase = 'idle' | 'telegraph' | 'attack' | 'recover';

export type StarburstTier = 0 | 1 | 2 | 3;

export type ModifierCategory = 'risk' | 'physics' | 'perception' | 'pace';

export type DailyModifierId =
  | 'glass_cannon'
  | 'volatile_chains'
  | 'hyper_gravity'
  | 'shrinking_paddle'
  | 'mirror_controls'
  | 'spotlight_arena'
  | 'fast_ball'
  | 'no_shield';

export interface DailyModifier {
  id: DailyModifierId;
  category: ModifierCategory;
  name: string;
  shortLabel: string;
  description: string;
  scoreBonus: number; // e.g. 0.40 = +40%
  accent: string;
}

export interface DailyChallengeConfig {
  dayKey: string; // YYYY-MM-DD (UTC)
  seed: number;
  code: string; // Human-readable seed tag e.g. PRISM-4K9A
  modifiers: [DailyModifier, DailyModifier];
  scoreMultiplier: number;
  resetTimestampMs: number;
}

export type PatternType =
  | 'hex'
  | 'circuit'
  | 'voronoi'
  | 'brushed'
  | 'synthgrid'
  | 'marble';

export type SkinTarget = 'all' | 'paddle' | 'bricks' | 'ball' | 'arena';

export interface ProceduralSkinConfig {
  id: string;
  name: string;
  subtitle: string;
  pattern: PatternType;
  primaryColor: string;
  accentColor: string;
  secondaryColor: string;
  bgColor: string;
  scale: number; // 1 to 10
  glow: number; // 0 to 1.5
  roughness: number; // 0.05 to 0.95
  metalness: number; // 0.0 to 1.0
  seed: number;
  customImageUrl?: string;
}

export interface BrickData {
  id: number;
  col: number;
  row: number;
  x: number;
  z: number;
  width: number;
  depth: number;
  hp: number;
  maxHp: number;
  kind: BrickKind;
  colorHex: string;
  points: number;
  alive: boolean;
  flashTimer: number;
  spawnDelay: number;
}

export interface BumperData {
  id: number;
  x: number;
  z: number;
  radius: number;
  hitFlash: number;
}

export interface StageBlueprint {
  stage: number;
  name: string;
  isBossStage: boolean;
  bossKind?: BossKind;
  bossName?: string;
  bossMaxHp?: number;
  bricks: BrickData[];
  bumpers: BumperData[];
  themeAccent: string;
}

export interface ActivePowerUpStatus {
  kind: PowerUpKind;
  label: string;
  remaining: number;
  duration: number;
  color: string;
}

export interface BossHudSnapshot {
  name: string;
  hp: number;
  maxHp: number;
  phase: number;
  attackPhase: BossAttackPhase;
  attackLabel: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  score: number;
  bestScore: number;
  dailyBestScore: number;
  dailyDayKey: string | null;
  dailySeedCode: string | null;
  dailyModifiers: DailyModifier[];
  dailyScoreMultiplier: number;
  stage: number;
  stageName: string;
  lives: number;
  maxLives: number;
  combo: number;
  comboTimerRatio: number; // 0..1
  maxCombo: number;
  starburstTier: StarburstTier;
  bricksLeft: number;
  bricksTotal: number;
  ballAttached: boolean;
  activePowerUps: ActivePowerUpStatus[];
  shieldActive: boolean;
  boss: BossHudSnapshot | null;
  lastRunIsNewRecord: boolean;
  lastRunWasVictory: boolean;
  laserCharges: number;
  dashCooldownRatio: number; // 0 = ready, 1 = just used
  overdriveLevel: number; // 0..1 intensity driven by combo/nova/boss
  unlockedCount: number;
  totalAchievements: number;
  neonShards: number;
  claimableMissions: number;
  fxEnhanced: boolean;
  muted: boolean;
}

export interface FloatingCallout {
  id: number;
  text: string;
  color: string;
  xPct: number; // 0..100 viewport X
  yPct: number; // 0..100 viewport Y
  large?: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  stage: number;
  maxCombo: number;
  date: string;
  isPlayer?: boolean;
  mode?: GameMode;
  dayKey?: string;
  modifiers?: DailyModifierId[];
  source?: 'local' | 'imported';
}

export const ARENA_CONSTANTS = {
  HALF_WIDTH: 9.0,
  TOP_Z: -12.2,
  BOTTOM_Z: 10.6,
  PADDLE_Z: 8.8,
  PADDLE_BASE_WIDTH: 3.4,
  PADDLE_WIDE_WIDTH: 5.0,
  PADDLE_DEPTH: 0.62,
  PADDLE_HEIGHT: 0.52,
  BALL_RADIUS: 0.34,
  BASE_BALL_SPEED: 13.8,
  MAX_BALL_SPEED: 23.5,
  MIN_Z_RATIO: 0.24,
  BRICK_COLS: 11,
  BRICK_WIDTH: 1.42,
  BRICK_DEPTH: 0.68,
  BRICK_HEIGHT: 0.54,
  BRICK_GAP_X: 0.14,
  BRICK_GAP_Z: 0.18,
  BRICK_TOP_Z: -10.2,
  POWERUP_DURATION: {
    laser: 11.0,
    wide: 14.0,
    nova: 8.0,
    slow: 9.5,
  },
  COMBO_WINDOW: 2.6,
  MAX_LIVES: 3,
} as const;
