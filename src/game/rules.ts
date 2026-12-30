import {
  ARENA_CONSTANTS,
  type BossKind,
  type BrickData,
  type BrickKind,
  type BumperData,
  type LeaderboardEntry,
  type PowerUpKind,
  type StageBlueprint,
} from './types';

export interface Vec2 {
  x: number;
  z: number;
}

export interface AabbHit {
  hit: boolean;
  nx: number;
  nz: number;
  penetration: number;
}

/**
 * Computes responsive paddle reflection vector based on hit offset and paddle velocity (English).
 * Guarantees a minimum vertical speed component so balls never get trapped in horizontal loops.
 */
export function computePaddleBounce(
  ballX: number,
  paddleX: number,
  paddleWidth: number,
  paddleVelocityX: number,
  speed: number,
): Vec2 {
  const halfW = Math.max(0.1, paddleWidth * 0.5);
  const rawOffset = (ballX - paddleX) / halfW;
  const clampedOffset = Math.max(-1, Math.min(1, rawOffset));

  // Max bounce deflection angle ~64 deg from vertical (-Z)
  const maxAngle = 1.12;
  const english = Math.max(-0.22, Math.min(0.22, paddleVelocityX * 0.011));
  const angle = Math.max(-maxAngle, Math.min(maxAngle, clampedOffset * maxAngle + english));

  let vx = Math.sin(angle) * speed;
  let vz = -Math.cos(angle) * speed;

  // Enforce safe vertical speed ratio
  const minAbsZ = speed * ARENA_CONSTANTS.MIN_Z_RATIO;
  if (Math.abs(vz) < minAbsZ) {
    vz = -minAbsZ;
    const remX = Math.sqrt(Math.max(0, speed * speed - vz * vz));
    vx = (vx >= 0 ? 1 : -1) * remX;
  }

  return { x: vx, z: vz };
}

/**
 * Normalizes a ball velocity vector to target speed while guarding against shallow horizontal traps.
 */
export function enforceBallVelocity(vx: number, vz: number, targetSpeed: number): Vec2 {
  let len = Math.hypot(vx, vz);
  if (len < 1e-5) {
    return { x: targetSpeed * 0.3, z: -targetSpeed * Math.sqrt(1 - 0.09) };
  }
  let nx = vx / len;
  let nz = vz / len;

  if (Math.abs(nz) < ARENA_CONSTANTS.MIN_Z_RATIO) {
    const signZ = nz < 0 ? -1 : 1;
    const signX = nx < 0 ? -1 : 1;
    nz = signZ * ARENA_CONSTANTS.MIN_Z_RATIO;
    nx = signX * Math.sqrt(1 - nz * nz);
  }
  return { x: nx * targetSpeed, z: nz * targetSpeed };
}

/**
 * Applies subtle Magnus-effect lateral curve force from ball spin, keeping speed constant.
 */
export function applyMagnusCurve(
  vx: number,
  vz: number,
  spin: number,
  dt: number,
  targetSpeed: number,
): Vec2 {
  if (Math.abs(spin) < 0.05) return { x: vx, z: vz };
  // Perpendicular unit direction to velocity on XZ plane
  const speed = Math.max(0.001, Math.hypot(vx, vz));
  const px = -vz / speed;
  const pz = vx / speed;
  const accel = spin * 2.15;
  return enforceBallVelocity(vx + px * accel * dt, vz + pz * accel * dt, targetSpeed);
}

/**
 * Circle-vs-circle collision helper for mid-arena arcade bumpers.
 */
export function circleIntersectsCircle(
  ax: number,
  az: number,
  ar: number,
  bx: number,
  bz: number,
  br: number,
): AabbHit {
  const dx = ax - bx;
  const dz = az - bz;
  const minDist = ar + br;
  const distSq = dx * dx + dz * dz;
  if (distSq > minDist * minDist) {
    return { hit: false, nx: 0, nz: 0, penetration: 0 };
  }
  const dist = Math.sqrt(distSq);
  if (dist < 1e-5) {
    return { hit: true, nx: 0, nz: 1, penetration: minDist };
  }
  return {
    hit: true,
    nx: dx / dist,
    nz: dz / dist,
    penetration: minDist - dist,
  };
}

/**
 * Normalizes an arena X coordinate (-HALF_WIDTH..+HALF_WIDTH) to Web Audio StereoPanner range (-0.85..+0.85).
 */
export function xToStereoPan(x: number): number {
  const norm = x / ARENA_CONSTANTS.HALF_WIDTH;
  return Math.max(-0.85, Math.min(0.85, norm * 0.85));
}

/**
 * Circle-vs-AABB collision test on the XZ playfield plane.
 */
export function circleIntersectsAabb(
  cx: number,
  cz: number,
  radius: number,
  bx: number,
  bz: number,
  bw: number,
  bd: number,
): AabbHit {
  const halfW = bw * 0.5;
  const halfD = bd * 0.5;
  const closestX = Math.max(bx - halfW, Math.min(bx + halfW, cx));
  const closestZ = Math.max(bz - halfD, Math.min(bz + halfD, cz));

  const dx = cx - closestX;
  const dz = cz - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq > radius * radius) {
    return { hit: false, nx: 0, nz: 0, penetration: 0 };
  }

  const dist = Math.sqrt(distSq);
  if (dist > 1e-5) {
    return {
      hit: true,
      nx: dx / dist,
      nz: dz / dist,
      penetration: radius - dist,
    };
  }

  // Ball center is inside the box: push out along shallowest axis
  const overlapX = halfW - Math.abs(cx - bx);
  const overlapZ = halfD - Math.abs(cz - bz);
  if (overlapX < overlapZ) {
    return {
      hit: true,
      nx: cx < bx ? -1 : 1,
      nz: 0,
      penetration: overlapX + radius,
    };
  }
  return {
    hit: true,
    nx: 0,
    nz: cz < bz ? -1 : 1,
    penetration: overlapZ + radius,
  };
}

/**
 * Reflects velocity (vx, vz) across unit normal (nx, nz).
 */
export function reflectVelocity(vx: number, vz: number, nx: number, nz: number): Vec2 {
  const dot = vx * nx + vz * nz;
  if (dot >= 0) return { x: vx, z: vz };
  return {
    x: vx - 2 * dot * nx,
    z: vz - 2 * dot * nz,
  };
}

/**
 * Calculates combo multiplier and score delta.
 */
export function computeBrickScore(basePoints: number, combo: number, stage: number): number {
  const multiplier = getComboMultiplier(combo);
  const stageBonus = 1 + Math.min(1.5, (stage - 1) * 0.08);
  return Math.round(basePoints * multiplier * stageBonus);
}

export function getComboMultiplier(combo: number): number {
  if (combo >= 24) return 4;
  if (combo >= 14) return 3;
  if (combo >= 6) return 2;
  return 1;
}

export function getStageBallSpeed(stage: number): number {
  const speed = ARENA_CONSTANTS.BASE_BALL_SPEED + (stage - 1) * 0.72;
  return Math.min(ARENA_CONSTANTS.MAX_BALL_SPEED, speed);
}

export function isBossStageNumber(stage: number): boolean {
  return stage > 0 && stage % 5 === 0;
}

const STAGE_NAMES = [
  'Neon Threshold',
  'Prism Bastion',
  'Twin Conduit',
  'Orbital Matrix',
  'Aegis Core',
  'Flux Corridor',
  'Vector Lattice',
  'Thermal Vault',
  'Obsidian Gate',
  'Hyperion Prism',
];

const ROW_PALETTES = [
  '#f43f5e', // coral rose
  '#f59e0b', // amber
  '#eab308', // solar gold
  '#10b981', // emerald
  '#06b6d4', // electric cyan
  '#3b82f6', // cobalt
  '#8b5cf6', // iris violet
];

function createBrick(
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
  let points = 100;
  let resolvedColor = colorHex;

  if (kind === 'armored') {
    maxHp = stage >= 7 ? 3 : 2;
    points = 220;
    resolvedColor = '#e2e8f0';
  } else if (kind === 'explosive') {
    maxHp = 1;
    points = 280;
    resolvedColor = '#fb923c';
  } else if (kind === 'prism') {
    maxHp = 2;
    points = 360;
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
    spawnDelay: row * 0.04 + Math.abs(col - 5) * 0.025,
  };
}

/**
 * Generates deterministic handcrafted formations for stages 1-4, 6-9, etc.,
 * and Boss Arena formations every 5th stage (5, 10, 15...).
 */
export function buildStageBlueprint(stage: number): StageBlueprint {
  const safeStage = Math.max(1, Math.floor(stage));
  const boss = isBossStageNumber(safeStage);
  const nameIdx = (safeStage - 1) % STAGE_NAMES.length;
  const name =
    safeStage <= STAGE_NAMES.length
      ? STAGE_NAMES[nameIdx]
      : boss
        ? `${STAGE_NAMES[nameIdx]} Mk.${Math.floor(safeStage / 5)}`
        : `${STAGE_NAMES[nameIdx]} ${safeStage}`;

  const bricks: BrickData[] = [];
  let nextId = 1;

  if (boss) {
    const bossTier = Math.floor(safeStage / 5);
    const bossKind: BossKind = bossTier % 2 === 1 ? 'aegis' : 'hyperion';
    const bossName = bossKind === 'aegis' ? 'AEGIS CORE' : 'HYPERION PRISM';
    const bossMaxHp = 18 + bossTier * 10;

    // Protective vanguard bumper bricks on the sides of the boss arena
    for (let r = 4; r <= 5; r++) {
      for (let c = 0; c < ARENA_CONSTANTS.BRICK_COLS; c++) {
        if (c >= 3 && c <= 7) continue; // open center lane toward boss
        const isExplosive = (c === 2 || c === 8) && r === 5;
        const kind: BrickKind = isExplosive ? 'explosive' : r === 4 ? 'armored' : 'standard';
        bricks.push(createBrick(nextId++, c, r, kind, safeStage, ROW_PALETTES[r % ROW_PALETTES.length]));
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
      themeAccent: bossKind === 'aegis' ? '#f43f5e' : '#a855f7',
    };
  }

  const pattern = (safeStage - 1) % 4;
  const rows = Math.min(7, 5 + Math.floor((safeStage - 1) / 3));
  const cols = ARENA_CONSTANTS.BRICK_COLS;
  const center = Math.floor(cols / 2);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const distC = Math.abs(c - center);
      let place = true;
      let kind: BrickKind = 'standard';

      if (pattern === 0) {
        // Chevron Fortress
        if (r === 0 && (c === 0 || c === cols - 1)) place = false;
        if (r === rows - 1 && distC % 2 === 1) place = false;
        if (r === 1 && distC === 0) kind = 'prism';
        else if (r === 2 && distC === 2) kind = 'explosive';
        else if (r === 0 && distC <= 2) kind = 'armored';
      } else if (pattern === 1) {
        // Prism Pillars
        if (c === 3 || c === 7) place = false;
        if (r === 0 && (c === 5 || c === 1 || c === 9)) kind = 'prism';
        else if (r === 2 && c === 5) kind = 'explosive';
        else if (r === rows - 1 && distC % 2 === 0) kind = 'armored';
      } else if (pattern === 2) {
        // Twin Bastion with explosive bridge
        if (c === center && r > 2) place = false;
        if (r === 1 && distC === 3) kind = 'explosive';
        else if (r === 2 && c === center) kind = 'explosive';
        else if (r === 0) kind = distC % 2 === 0 ? 'armored' : 'prism';
        else if (distC === 1 && r === rows - 1) kind = 'armored';
      } else {
        // Orbital Matrix diamond
        if (r === 0 && distC > 3) place = false;
        if (r === rows - 1 && distC > 4) place = false;
        if (r === 2 && (distC === 0 || distC === 4)) kind = 'explosive';
        else if ((r === 1 || r === 3) && distC === 2) kind = 'prism';
        else if (r === 0 && distC <= 1) kind = 'armored';
      }

      // Scale armored density on higher loops
      if (place && kind === 'standard' && safeStage >= 6 && (r + c) % 5 === 0) {
        kind = 'armored';
      }

      if (place) {
        const color = ROW_PALETTES[(r + safeStage - 1) % ROW_PALETTES.length];
        bricks.push(createBrick(nextId++, c, r, kind, safeStage, color));
      }
    }
  }

  // Guarantee at least one brick
  if (bricks.length === 0) {
    bricks.push(createBrick(1, center, 2, 'prism', safeStage, '#22d3ee'));
  }

  // Mid-arena energy bumpers appear starting stage 2 for rich pinball-style rebounds
  const bumpers: BumperData[] = [];
  if (safeStage >= 2) {
    if (pattern === 1 || pattern === 2) {
      bumpers.push(
        { id: 1, x: -4.2, z: 0.8, radius: 0.58, hitFlash: 0 },
        { id: 2, x: 4.2, z: 0.8, radius: 0.58, hitFlash: 0 },
      );
    } else if (pattern === 3) {
      bumpers.push(
        { id: 1, x: 0, z: 0.4, radius: 0.68, hitFlash: 0 },
        { id: 2, x: -5.4, z: 1.8, radius: 0.54, hitFlash: 0 },
        { id: 3, x: 5.4, z: 1.8, radius: 0.54, hitFlash: 0 },
      );
    }
  }

  return {
    stage: safeStage,
    name,
    isBossStage: false,
    bricks,
    bumpers,
    themeAccent: ROW_PALETTES[(safeStage - 1) % ROW_PALETTES.length],
  };
}

/**
 * Deterministic power-up drop selector biased toward exciting arcade combos.
 */
export function rollPowerUpKind(roll: number): PowerUpKind {
  const clamped = Math.max(0, Math.min(0.9999, roll));
  if (clamped < 0.24) return 'multi';
  if (clamped < 0.46) return 'laser';
  if (clamped < 0.64) return 'wide';
  if (clamped < 0.78) return 'shield';
  if (clamped < 0.9) return 'nova';
  return 'slow';
}

export const POWERUP_META: Record<PowerUpKind, { label: string; color: string; short: string }> = {
  multi: { label: 'Multi-Ball', color: '#22d3ee', short: 'x3' },
  laser: { label: 'Twin Lasers', color: '#fb7185', short: 'LZ' },
  wide: { label: 'Wide Paddle', color: '#34d399', short: 'WD' },
  shield: { label: 'Floor Shield', color: '#a78bfa', short: 'SH' },
  nova: { label: 'Nova Pierce', color: '#fbbf24', short: 'NV' },
  slow: { label: 'Chrono Slow', color: '#38bdf8', short: 'SL' },
};

const LEADERBOARD_KEY = 'prism_break_leaderboard_v2';
const CALLSIGN_KEY = 'prism_break_callsign_v1';

export const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [];

export function insertLeaderboardEntry(
  existing: LeaderboardEntry[],
  entry: Omit<LeaderboardEntry, 'id' | 'date'>,
  dateStr?: string,
): { entries: LeaderboardEntry[]; rank: number; isNewBest: boolean } {
  const safeName = (entry.name || 'PLAYER').trim().toUpperCase().slice(0, 10) || 'PLAYER';
  const prevBest = existing.reduce((max, item) => Math.max(max, item.score), 0);
  const newEntry: LeaderboardEntry = {
    id: `run-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    name: safeName,
    score: Math.max(0, Math.round(entry.score)),
    stage: Math.max(1, Math.floor(entry.stage)),
    maxCombo: Math.max(0, Math.floor(entry.maxCombo)),
    date: dateStr || new Date().toISOString().slice(0, 10),
    isPlayer: true,
    mode: entry.mode ?? 'arcade',
    source: 'local',
  };

  const merged = [...existing, newEntry]
    .sort((a, b) => b.score - a.score || b.stage - a.stage)
    .slice(0, 10);

  const rank = merged.findIndex((item) => item.id === newEntry.id);
  return {
    entries: merged,
    rank: rank >= 0 ? rank + 1 : -1,
    isNewBest: newEntry.score > prevBest,
  };
}

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.score === 'number' && !String(item.id).startsWith('seed-')).slice(0, 10);
  } catch {
    return [];
  }
}

export function saveLeaderboard(entries: LeaderboardEntry[]): void {
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(entries.slice(0, 10)));
  } catch {
    // Ignore quota errors in private browsing
  }
}

export function loadCallsign(): string {
  try {
    return localStorage.getItem(CALLSIGN_KEY) || 'PLAYER';
  } catch {
    return 'PLAYER';
  }
}

export function saveCallsign(name: string): void {
  try {
    const clean = (name || 'PLAYER').trim().toUpperCase().slice(0, 10) || 'PLAYER';
    localStorage.setItem(CALLSIGN_KEY, clean);
  } catch {
    // Ignore storage errors
  }
}
