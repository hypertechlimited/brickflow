import {
  ARENA_CONSTANTS,
  type BossKind,
  type BrickData,
  type BrickKind,
  type BumperData,
  type DailyChallengeConfig,
  type DailyModifier,
  type DailyModifierId,
  type LeaderboardEntry,
  type ModifierCategory,
  type PowerUpKind,
  type StageBlueprint,
} from './types';

export const DAILY_MODIFIERS: Record<DailyModifierId, DailyModifier> = {
  glass_cannon: {
    id: 'glass_cannon',
    category: 'risk',
    name: 'Glass Cannon',
    shortLabel: '1 Life · 2× Pts',
    description: 'Start with a single life. Every brick and boss hit awards double base points.',
    scoreBonus: 0.45,
    accent: '#f43f5e',
  },
  volatile_chains: {
    id: 'volatile_chains',
    category: 'risk',
    name: 'Volatile Chains',
    shortLabel: 'Chain Blasts',
    description: 'Breaking any brick sends a short radial shockwave into adjacent bricks.',
    scoreBonus: 0.3,
    accent: '#fb923c',
  },
  hyper_gravity: {
    id: 'hyper_gravity',
    category: 'physics',
    name: 'Hyper-Gravity',
    shortLabel: 'Curved Pull',
    description: 'Strong downward pull bends ball arcs toward the paddle and boosts spin curve.',
    scoreBonus: 0.35,
    accent: '#f59e0b',
  },
  shrinking_paddle: {
    id: 'shrinking_paddle',
    category: 'physics',
    name: 'Shrinking Paddle',
    shortLabel: 'Tapered Deck',
    description: 'Base paddle narrows with each cleared stage down to 68% width.',
    scoreBonus: 0.3,
    accent: '#fbbf24',
  },
  mirror_controls: {
    id: 'mirror_controls',
    category: 'perception',
    name: 'Mirror Controls',
    shortLabel: 'Inverted Axis',
    description: 'Horizontal steering reverses left and right across mouse, keyboard, and touch.',
    scoreBonus: 0.4,
    accent: '#eab308',
  },
  spotlight_arena: {
    id: 'spotlight_arena',
    category: 'perception',
    name: 'Spotlight Arena',
    shortLabel: 'Low Visibility',
    description: 'Chamber lights dim low while focused spotlight cones track the ball and paddle.',
    scoreBonus: 0.35,
    accent: '#38bdf8',
  },
  fast_ball: {
    id: 'fast_ball',
    category: 'pace',
    name: 'Fast Ball',
    shortLabel: '+22% Speed',
    description: 'Every stage runs at elevated ball velocity with tighter hit-stop impact feel.',
    scoreBonus: 0.3,
    accent: '#22d3ee',
  },
  no_shield: {
    id: 'no_shield',
    category: 'pace',
    name: 'No Floor Shield',
    shortLabel: 'Shields Off',
    description: 'Safety floor shields never drop; pickups convert into offensive power-ups.',
    scoreBonus: 0.25,
    accent: '#a78bfa',
  },
};

const MODIFIERS_BY_CATEGORY: Record<ModifierCategory, DailyModifierId[]> = {
  risk: ['glass_cannon', 'volatile_chains'],
  physics: ['hyper_gravity', 'shrinking_paddle'],
  perception: ['mirror_controls', 'spotlight_arena'],
  pace: ['fast_ball', 'no_shield'],
};

const CATEGORY_LIST: ModifierCategory[] = ['risk', 'physics', 'perception', 'pace'];

/**
 * FNV-1a 32-bit string hash for deterministic daily seed generation.
 */
export function hashStringFNV1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Fast, deterministic Mulberry32 PRNG returning floats in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Returns YYYY-MM-DD in UTC, shifted by optional day offset (e.g., -1 for yesterday).
 */
export function getUtcDateKey(offsetDays = 0, nowMs = Date.now()): string {
  const date = new Date(nowMs + offsetDays * 86_400_000);
  return date.toISOString().slice(0, 10);
}

/**
 * Returns epoch ms of the next UTC midnight reset for a given dayKey or current time.
 */
export function getNextUtcMidnightMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
}

function seedToShortCode(seed: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let v = seed >>> 0;
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[v % chars.length];
    v = Math.floor(v / chars.length);
  }
  return `PRISM-${out}`;
}

/**
 * Builds the deterministic Daily Challenge configuration for a UTC date key.
 * Always pairs two modifiers from distinct categories to guarantee fair, synergistic rules.
 */
export function getDailyChallenge(dayKey = getUtcDateKey()): DailyChallengeConfig {
  const seed = hashStringFNV1a(`prism-break-daily::${dayKey}`);
  const rng = createSeededRng(seed);

  const shuffledCategories = [...CATEGORY_LIST];
  for (let i = shuffledCategories.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledCategories[i], shuffledCategories[j]] = [shuffledCategories[j], shuffledCategories[i]];
  }

  const catA = shuffledCategories[0];
  const catB = shuffledCategories[1];
  const poolA = MODIFIERS_BY_CATEGORY[catA];
  const poolB = MODIFIERS_BY_CATEGORY[catB];

  const modA = DAILY_MODIFIERS[poolA[Math.floor(rng() * poolA.length)]];
  const modB = DAILY_MODIFIERS[poolB[Math.floor(rng() * poolB.length)]];

  const scoreMultiplier = Number((1 + modA.scoreBonus + modB.scoreBonus).toFixed(2));
  const [y, m, d] = dayKey.split('-').map(Number);
  const resetTimestampMs = Date.UTC(y, (m || 1) - 1, (d || 1) + 1, 0, 0, 0, 0);

  return {
    dayKey,
    seed,
    code: seedToShortCode(seed),
    modifiers: [modA, modB],
    scoreMultiplier,
    resetTimestampMs,
  };
}

export function hasModifier(modifiers: DailyModifier[], id: DailyModifierId): boolean {
  return modifiers.some((m) => m.id === id);
}

export function getShrinkingPaddleWidth(stage: number): number {
  const scale = Math.max(0.68, 1 - Math.max(0, stage - 1) * 0.055);
  return Number((ARENA_CONSTANTS.PADDLE_BASE_WIDTH * scale).toFixed(3));
}

export function rollDailyPowerUpKind(roll: number, noShield: boolean): PowerUpKind {
  const clamped = Math.max(0, Math.min(0.9999, roll));
  if (noShield) {
    if (clamped < 0.28) return 'multi';
    if (clamped < 0.56) return 'laser';
    if (clamped < 0.74) return 'wide';
    if (clamped < 0.9) return 'nova';
    return 'slow';
  }
  if (clamped < 0.24) return 'multi';
  if (clamped < 0.46) return 'laser';
  if (clamped < 0.64) return 'wide';
  if (clamped < 0.78) return 'shield';
  if (clamped < 0.9) return 'nova';
  return 'slow';
}

const DAILY_STAGE_NAMES = [
  'Solar Drift',
  'Glass Bastion',
  'Split Conduit',
  'Mirror Lattice',
  'Aegis Core',
  'Fault Line',
  'Amber Vault',
  'Radial Spire',
  'Crossfire Gate',
  'Hyperion Prism',
];

const DAILY_PALETTES = [
  '#f59e0b',
  '#fb923c',
  '#22d3ee',
  '#38bdf8',
  '#f43f5e',
  '#eab308',
  '#a78bfa',
];

function createDailyBrick(
  id: number,
  col: number,
  row: number,
  kind: BrickKind,
  stage: number,
  colorHex: string,
): BrickData {
  const totalW =
    ARENA_CONSTANTS.BRICK_COLS * ARENA_CONSTANTS.BRICK_WIDTH +
    (ARENA_CONSTANTS.BRICK_COLS - 1) * ARENA_CONSTANTS.BRICK_GAP_X;
  const startX = -totalW * 0.5 + ARENA_CONSTANTS.BRICK_WIDTH * 0.5;

  const x = startX + col * (ARENA_CONSTANTS.BRICK_WIDTH + ARENA_CONSTANTS.BRICK_GAP_X);
  const z = ARENA_CONSTANTS.BRICK_TOP_Z + row * (ARENA_CONSTANTS.BRICK_DEPTH + ARENA_CONSTANTS.BRICK_GAP_Z);

  let maxHp = 1;
  let points = 120;
  let resolvedColor = colorHex;

  if (kind === 'armored') {
    maxHp = stage >= 6 ? 3 : 2;
    points = 240;
    resolvedColor = '#e2e8f0';
  } else if (kind === 'explosive') {
    maxHp = 1;
    points = 300;
    resolvedColor = '#fb923c';
  } else if (kind === 'prism') {
    maxHp = 2;
    points = 380;
    resolvedColor = '#22d3ee';
  }

  return {
    id,
    col,
    row,
    x,
    z,
    width: ARENA_CONSTANTS.BRICK_WIDTH,
    depth: ARENA_CONSTANTS.BRICK_DEPTH,
    hp: maxHp,
    maxHp,
    kind,
    colorHex: resolvedColor,
    points,
    alive: true,
    flashTimer: 0,
    spawnDelay: row * 0.036 + Math.abs(col - 5) * 0.022,
  };
}

/**
 * Generates deterministic, symmetric brick formations & bumpers for a Daily Challenge stage.
 * Every player worldwide sees the exact same layout for a given dayKey + stage.
 */
export function buildDailyStageBlueprint(stage: number, dayKey: string): StageBlueprint {
  const safeStage = Math.max(1, Math.floor(stage));
  const seed = hashStringFNV1a(`prism-daily-stage::${dayKey}::${safeStage}`);
  const rng = createSeededRng(seed);
  const isBoss = safeStage % 5 === 0;
  const nameIdx = (safeStage - 1) % DAILY_STAGE_NAMES.length;
  const name = isBoss
    ? safeStage / 5 === 1
      ? 'Daily Aegis'
      : 'Daily Hyperion'
    : DAILY_STAGE_NAMES[nameIdx];

  const bricks: BrickData[] = [];
  let nextId = 1;

  if (isBoss) {
    const bossTier = Math.floor(safeStage / 5);
    const bossKind: BossKind = (hashStringFNV1a(dayKey) + bossTier) % 2 === 1 ? 'aegis' : 'hyperion';
    const bossName = bossKind === 'aegis' ? 'AEGIS CORE' : 'HYPERION PRISM';
    const bossMaxHp = 18 + bossTier * 10;

    for (let r = 4; r <= 5; r++) {
      for (let c = 0; c < ARENA_CONSTANTS.BRICK_COLS; c++) {
        if (c >= 3 && c <= 7) continue;
        const isExp = (c === 2 || c === 8) && r === 5;
        const kind: BrickKind = isExp ? 'explosive' : r === 4 ? 'armored' : 'standard';
        bricks.push(createDailyBrick(nextId++, c, r, kind, safeStage, DAILY_PALETTES[r % DAILY_PALETTES.length]));
      }
    }

    const bumpers: BumperData[] = [
      { id: 1, x: -4.8, z: -0.6, radius: 0.62, hitFlash: 0 },
      { id: 2, x: 4.8, z: -0.6, radius: 0.62, hitFlash: 0 },
    ];

    return {
      stage: safeStage,
      name,
      isBossStage: true,
      bossKind,
      bossName,
      bossMaxHp,
      bricks,
      bumpers,
      themeAccent: '#f59e0b',
    };
  }

  const rows = Math.min(7, 5 + Math.floor((safeStage - 1) / 3));
  const cols = ARENA_CONSTANTS.BRICK_COLS;
  const halfCols = Math.ceil(cols / 2);
  const accentOffset = Math.floor(rng() * DAILY_PALETTES.length);

  for (let r = 0; r < rows; r++) {
    for (let hc = 0; hc < halfCols; hc++) {
      const mirrorC = cols - 1 - hc;
      const fillRoll = rng();
      const place = r === 1 || r === 2 || fillRoll > 0.24;
      if (!place) continue;

      const kindRoll = rng();
      let kind: BrickKind = 'standard';
      if (kindRoll < 0.11) kind = 'explosive';
      else if (kindRoll < 0.22) kind = 'prism';
      else if (kindRoll < 0.36 + Math.min(0.14, safeStage * 0.02)) kind = 'armored';

      const color = DAILY_PALETTES[(r + accentOffset) % DAILY_PALETTES.length];
      bricks.push(createDailyBrick(nextId++, hc, r, kind, safeStage, color));
      if (mirrorC !== hc) {
        bricks.push(createDailyBrick(nextId++, mirrorC, r, kind, safeStage, color));
      }
    }
  }

  if (bricks.length < 18) {
    for (let c = 1; c < cols - 1; c++) {
      if (!bricks.some((b) => b.row === 2 && b.col === c)) {
        bricks.push(createDailyBrick(nextId++, c, 2, c % 3 === 0 ? 'prism' : 'standard', safeStage, '#f59e0b'));
      }
    }
  }

  const bumpers: BumperData[] = [];
  const bumperLayout = Math.floor(rng() * 3);
  if (bumperLayout === 0) {
    bumpers.push(
      { id: 1, x: -4.4, z: 0.7, radius: 0.58, hitFlash: 0 },
      { id: 2, x: 4.4, z: 0.7, radius: 0.58, hitFlash: 0 },
    );
  } else if (bumperLayout === 1) {
    bumpers.push({ id: 1, x: 0, z: 0.5, radius: 0.68, hitFlash: 0 });
  } else {
    bumpers.push(
      { id: 1, x: 0, z: 0.2, radius: 0.6, hitFlash: 0 },
      { id: 2, x: -5.2, z: 1.7, radius: 0.52, hitFlash: 0 },
      { id: 3, x: 5.2, z: 1.7, radius: 0.52, hitFlash: 0 },
    );
  }

  return {
    stage: safeStage,
    name,
    isBossStage: false,
    bricks,
    bumpers,
    themeAccent: DAILY_PALETTES[accentOffset],
  };
}

// ---------- Local Daily Leaderboard Store & Friend Share Codes ----------

const DAILY_LEADERBOARD_KEY = 'prism_break_daily_boards_v1';

type DailyBoardMap = Record<string, LeaderboardEntry[]>;

export function loadDailyBoardMap(): DailyBoardMap {
  try {
    const raw = localStorage.getItem(DAILY_LEADERBOARD_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as DailyBoardMap;
  } catch {
    return {};
  }
}

export function saveDailyBoardMap(map: DailyBoardMap): void {
  try {
    // Keep last 7 UTC days to keep storage tidy
    const keys = Object.keys(map).sort().slice(-7);
    const trimmed: DailyBoardMap = {};
    for (const k of keys) trimmed[k] = map[k].slice(0, 20);
    localStorage.setItem(DAILY_LEADERBOARD_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDailyEntries(dayKey: string): LeaderboardEntry[] {
  const map = loadDailyBoardMap();
  return [...(map[dayKey] ?? [])].sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo);
}

/**
 * Unlimited retries: keeps only the highest Daily score for the player on this dayKey.
 * Strictly returns isNewBest = true only if the new run beats the player's previous daily best.
 */
export function upsertDailyBestEntry(
  existing: LeaderboardEntry[],
  entry: {
    name: string;
    score: number;
    stage: number;
    maxCombo: number;
    dayKey: string;
    modifiers: DailyModifierId[];
    source?: 'local' | 'imported';
    isPlayer?: boolean;
  },
): { entries: LeaderboardEntry[]; rank: number; isNewBest: boolean; updated: boolean } {
  const safeName = (entry.name || 'PLAYER').trim().toUpperCase().slice(0, 10) || 'PLAYER';
  const safeScore = Math.max(0, Math.round(entry.score));
  const safeStage = Math.max(1, Math.floor(entry.stage));
  const safeCombo = Math.max(0, Math.floor(entry.maxCombo));
  const source = entry.source ?? 'local';
  const isPlayer = entry.isPlayer ?? source === 'local';

  const prevBestIdx = existing.findIndex((item) =>
    isPlayer ? item.isPlayer && item.source !== 'imported' : item.name === safeName && item.source === 'imported',
  );
  const prevBestScore = prevBestIdx >= 0 ? existing[prevBestIdx].score : -1;

  if (prevBestIdx >= 0 && safeScore <= prevBestScore) {
    const sorted = [...existing].sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo);
    const rank = sorted.findIndex((i) => i.id === existing[prevBestIdx].id);
    return { entries: sorted, rank: rank >= 0 ? rank + 1 : -1, isNewBest: false, updated: false };
  }

  const nextEntry: LeaderboardEntry = {
    id: isPlayer ? `daily-self-${entry.dayKey}` : `daily-imp-${entry.dayKey}-${safeName}-${safeScore}`,
    name: safeName,
    score: safeScore,
    stage: safeStage,
    maxCombo: safeCombo,
    date: entry.dayKey,
    dayKey: entry.dayKey,
    mode: 'daily',
    modifiers: entry.modifiers,
    isPlayer,
    source,
  };

  const filtered = existing.filter((_, idx) => idx !== prevBestIdx);
  const merged = [...filtered, nextEntry]
    .sort((a, b) => b.score - a.score || b.maxCombo - a.maxCombo)
    .slice(0, 20);

  const rank = merged.findIndex((item) => item.id === nextEntry.id);
  return {
    entries: merged,
    rank: rank >= 0 ? rank + 1 : -1,
    isNewBest: safeScore > Math.max(0, prevBestScore),
    updated: true,
  };
}

/**
 * Encodes a compact human-shareable Daily Challenge result code for offline friend comparisons.
 * Format: PB1:<YYYY-MM-DD>:<CALLSIGN>:<SCORE>:<STAGE>:<COMBO>:<CHECKSUM>
 */
export function encodeDailyShareCode(params: {
  dayKey: string;
  name: string;
  score: number;
  stage: number;
  maxCombo: number;
}): string {
  const cleanName = (params.name || 'PLAYER').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'PLAYER';
  const s = Math.max(0, Math.round(params.score));
  const st = Math.max(1, Math.floor(params.stage));
  const cb = Math.max(0, Math.floor(params.maxCombo));
  const payload = `PB1:${params.dayKey}:${cleanName}:${s}:${st}:${cb}`;
  const sum = (hashStringFNV1a(payload) % 0xffff).toString(36).toUpperCase().padStart(4, '0');
  return `${payload}:${sum}`;
}

export function decodeDailyShareCode(
  code: string,
): { dayKey: string; name: string; score: number; stage: number; maxCombo: number } | null {
  const trimmed = (code || '').trim().toUpperCase();
  const parts = trimmed.split(':');
  if (parts.length !== 7 || parts[0] !== 'PB1') return null;
  const [, dayKey, name, scoreStr, stageStr, comboStr, checksum] = parts;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null;
  if (!/^[A-Z0-9]{1,10}$/.test(name)) return null;
  const score = Number(scoreStr);
  const stage = Number(stageStr);
  const maxCombo = Number(comboStr);
  if (!Number.isInteger(score) || score < 0 || score > 25_000_000) return null;
  if (!Number.isInteger(stage) || stage < 1 || stage > 500) return null;
  if (!Number.isInteger(maxCombo) || maxCombo < 0 || maxCombo > 5000) return null;

  const payload = `PB1:${dayKey}:${name}:${score}:${stage}:${maxCombo}`;
  const expected = (hashStringFNV1a(payload) % 0xffff).toString(36).toUpperCase().padStart(4, '0');
  if (checksum !== expected) return null;

  return { dayKey, name, score, stage, maxCombo };
}
