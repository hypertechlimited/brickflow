import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMagnusCurve,
  buildStageBlueprint,
  circleIntersectsAabb,
  circleIntersectsCircle,
  computeBrickScore,
  computePaddleBounce,
  enforceBallVelocity,
  getComboMultiplier,
  insertLeaderboardEntry,
  isBossStageNumber,
  reflectVelocity,
  rollPowerUpKind,
  xToStereoPan,
} from './rules';
import { ARENA_CONSTANTS } from './types';

test('paddle bounce deflects left/right based on hit position and preserves speed', () => {
  const speed = 15;
  const center = computePaddleBounce(0, 0, 3.4, 0, speed);
  assert.ok(center.z < -speed * 0.95, 'center hit should shoot almost straight up');
  assert.ok(Math.abs(Math.hypot(center.x, center.z) - speed) < 1e-4);

  const left = computePaddleBounce(-1.6, 0, 3.4, 0, speed);
  assert.ok(left.x < -5, 'left edge hit should deflect sharply left');
  assert.ok(left.z < -speed * ARENA_CONSTANTS.MIN_Z_RATIO);

  const right = computePaddleBounce(1.6, 0, 3.4, 0, speed);
  assert.ok(right.x > 5, 'right edge hit should deflect sharply right');
  assert.ok(right.z < -speed * ARENA_CONSTANTS.MIN_Z_RATIO);
});

test('paddle velocity adds English spin without breaking minimum vertical angle', () => {
  const speed = 14;
  const neutral = computePaddleBounce(0, 0, 3.4, 0, speed);
  const spinRight = computePaddleBounce(0, 0, 3.4, 18, speed);
  assert.ok(spinRight.x > neutral.x);
  assert.ok(Math.abs(spinRight.z) >= speed * ARENA_CONSTANTS.MIN_Z_RATIO);
});

test('enforceBallVelocity corrects near-horizontal trap vectors', () => {
  const v = enforceBallVelocity(10, 0.1, 16);
  assert.ok(Math.abs(Math.hypot(v.x, v.z) - 16) < 1e-4);
  assert.ok(Math.abs(v.z) >= 16 * ARENA_CONSTANTS.MIN_Z_RATIO - 1e-4);
});

test('circleIntersectsAabb detects hits, normals, and misses', () => {
  const miss = circleIntersectsAabb(5, 5, 0.3, 0, 0, 2, 1);
  assert.equal(miss.hit, false);

  const bottomHit = circleIntersectsAabb(0, 0.7, 0.35, 0, 0, 2, 1);
  assert.equal(bottomHit.hit, true);
  assert.ok(bottomHit.nz > 0.9, 'bottom hit normal should point +Z');
  assert.ok(bottomHit.penetration > 0);

  const reflected = reflectVelocity(2, -10, bottomHit.nx, bottomHit.nz);
  assert.ok(reflected.z > 0, 'velocity should bounce away along +Z');
});

test('stage blueprints spawn bosses every 5th stage and non-empty bricks otherwise', () => {
  assert.equal(isBossStageNumber(1), false);
  assert.equal(isBossStageNumber(4), false);
  assert.equal(isBossStageNumber(5), true);
  assert.equal(isBossStageNumber(10), true);

  const s1 = buildStageBlueprint(1);
  assert.equal(s1.isBossStage, false);
  assert.ok(s1.bricks.length >= 25);

  const s5 = buildStageBlueprint(5);
  assert.equal(s5.isBossStage, true);
  assert.equal(s5.bossKind, 'aegis');
  assert.ok((s5.bossMaxHp ?? 0) > 20);

  const s10 = buildStageBlueprint(10);
  assert.equal(s10.isBossStage, true);
  assert.equal(s10.bossKind, 'hyperion');
  assert.ok((s10.bossMaxHp ?? 0) > (s5.bossMaxHp ?? 0));
});

test('scoring scales with combo multiplier and stage number', () => {
  assert.equal(getComboMultiplier(1), 1);
  assert.equal(getComboMultiplier(8), 2);
  assert.equal(getComboMultiplier(16), 3);
  assert.equal(getComboMultiplier(30), 4);
  assert.ok(computeBrickScore(100, 15, 3) > computeBrickScore(100, 1, 1));
});

test('power-up rolls cover all 6 power-up types', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) {
    seen.add(rollPowerUpKind(i / 100));
  }
  assert.deepEqual([...seen].sort(), ['laser', 'multi', 'nova', 'shield', 'slow', 'wide']);
});

test('leaderboard sorts descending, flags new record, and caps at 10', () => {
  const base = Array.from({ length: 10 }, (_, idx) => ({
    id: `b-${idx}`,
    name: `P${idx}`,
    score: (10 - idx) * 1000,
    stage: 1,
    maxCombo: 5,
    date: '2026-12-01',
  }));

  const result = insertLeaderboardEntry(base, {
    name: 'champ',
    score: 25000,
    stage: 6,
    maxCombo: 22,
  }, '2026-12-30');

  assert.equal(result.isNewBest, true);
  assert.equal(result.rank, 1);
  assert.equal(result.entries.length, 10);
  assert.equal(result.entries[0].name, 'CHAMP');
  assert.equal(result.entries[0].score, 25000);
});

test('applyMagnusCurve curves velocity laterally while preserving target speed', () => {
  const straight = applyMagnusCurve(0, -15, 0, 0.05, 15);
  assert.equal(straight.x, 0);
  assert.equal(straight.z, -15);

  const curved = applyMagnusCurve(0, -15, 4.0, 0.1, 15);
  assert.ok(Math.abs(curved.x) > 0.4, 'spin should impart lateral velocity curve');
  assert.ok(Math.abs(Math.hypot(curved.x, curved.z) - 15) < 1e-4);
});

test('circleIntersectsCircle handles bumper impacts and stereo pan clamps cleanly', () => {
  const miss = circleIntersectsCircle(0, 0, 0.34, 3, 0, 0.6);
  assert.equal(miss.hit, false);

  const hit = circleIntersectsCircle(0.7, 0, 0.34, 0, 0, 0.6);
  assert.equal(hit.hit, true);
  assert.ok(hit.nx > 0.99);
  assert.ok(hit.penetration > 0.2);

  assert.equal(xToStereoPan(0), 0);
  assert.ok(xToStereoPan(-20) >= -0.85);
  assert.ok(xToStereoPan(20) <= 0.85);

  const s2 = buildStageBlueprint(2);
  assert.ok(s2.bumpers.length >= 2, 'stage 2+ should include mid-arena bumpers');
});

test('achievement evaluator unlocks Combo Master, Boss Hunter, and Laser Specialist once', async () => {
  const { EMPTY_STATS, evaluateNewUnlocks } = await import('./achievements');
  const stats = {
    ...EMPTY_STATS,
    totalBricksBroken: 30,
    bestCombo: 22,
    bossesDefeated: 1,
    laserKills: 25,
  };
  const first = evaluateNewUnlocks(stats, {}, '2026-12-30T00:00:00.000Z');
  const ids = first.newlyUnlocked.map((a) => a.id);
  assert.ok(ids.includes('first_shatter'));
  assert.ok(ids.includes('combo_master'));
  assert.ok(ids.includes('boss_hunter'));
  assert.ok(ids.includes('laser_specialist'));
  assert.ok(!ids.includes('overdrive_legend'));

  // Re-evaluating with same stats should not duplicate unlocks
  const second = evaluateNewUnlocks(stats, first.unlocked, '2026-12-30T00:01:00.000Z');
  assert.equal(second.newlyUnlocked.length, 0);
});

test('daily missions generate 3 deterministic contracts per UTC day, track progress, claim rewards, and reroll', async () => {
  const {
    ALL_CLEAR_BONUS_SHARDS,
    REROLL_COST_SHARDS,
    applyMissionProgress,
    claimMissionReward,
    createInitialMissionStore,
    ensureFreshDailyMissions,
    rerollDailyMission,
  } = await import('./missions');

  const s1 = createInitialMissionStore('2026-12-30');
  const s1Repeat = createInitialMissionStore('2026-12-30');
  assert.equal(s1.missions.length, 3);
  assert.deepEqual(
    s1.missions.map((m) => m.id),
    s1Repeat.missions.map((m) => m.id),
    'same UTC date key should generate identical missions',
  );

  // Next day rotates automatically
  const nextDay = ensureFreshDailyMissions(s1, '2026-12-31');
  assert.equal(nextDay.dateKey, '2026-12-31');
  assert.notEqual(nextDay.missions[0].id, s1.missions[0].id);

  // Complete all 3 missions and verify all-clear bonus + streak
  let working = { ...s1, neonShards: 100 };
  for (const m of working.missions) {
    const prog = applyMissionProgress(working, { metric: m.metric, value: m.target });
    assert.equal(prog.newlyCompleted.length, 1);
    working = prog.store;
  }
  const baseExpected = working.missions.reduce((acc, m) => acc + m.rewardShards, 0) + ALL_CLEAR_BONUS_SHARDS;
  let earnedTotal = 0;
  for (const m of working.missions) {
    const res = claimMissionReward(working, m.id);
    earnedTotal += res.earned;
    working = res.store;
  }
  assert.equal(earnedTotal, baseExpected);
  assert.equal(working.streakDays, 1);
  assert.equal(working.allClearBonusClaimed, true);

  // Reroll deducts Shards and swaps contract metric
  const fresh = createInitialMissionStore('2026-12-30');
  const oldMetric = fresh.missions[0].metric;
  const rerolled = rerollDailyMission(fresh, fresh.missions[0].id, 0.25);
  assert.equal(rerolled.success, true);
  assert.equal(rerolled.store.neonShards, fresh.neonShards - REROLL_COST_SHARDS);
  assert.notEqual(rerolled.store.missions[0].metric, oldMetric);
});

test('daily challenge generates deterministic seed, distinct modifier categories, and symmetric blueprints', async () => {
  const {
    buildDailyStageBlueprint,
    decodeDailyShareCode,
    encodeDailyShareCode,
    getDailyChallenge,
    getShrinkingPaddleWidth,
    rollDailyPowerUpKind,
    upsertDailyBestEntry,
  } = await import('./dailyChallenge');

  const c1 = getDailyChallenge('2026-12-30');
  const c2 = getDailyChallenge('2026-12-30');
  assert.equal(c1.seed, c2.seed);
  assert.equal(c1.code, c2.code);
  assert.deepEqual(c1.modifiers.map((m) => m.id), c2.modifiers.map((m) => m.id));
  assert.notEqual(
    c1.modifiers[0].category,
    c1.modifiers[1].category,
    'daily dual modifiers must come from distinct categories',
  );
  assert.ok(c1.scoreMultiplier > 1.2);

  const stageA = buildDailyStageBlueprint(1, '2026-12-30');
  const stageB = buildDailyStageBlueprint(1, '2026-12-30');
  assert.equal(stageA.bricks.length, stageB.bricks.length);
  assert.deepEqual(
    stageA.bricks.map((b) => [b.col, b.row, b.kind]),
    stageB.bricks.map((b) => [b.col, b.row, b.kind]),
  );

  // No shield modifier suppresses shield drops cleanly
  for (let i = 0; i < 100; i++) {
    assert.notEqual(rollDailyPowerUpKind(i / 100, true), 'shield');
  }

  // Shrinking paddle clamps safely at 68% width
  assert.ok(getShrinkingPaddleWidth(1) > getShrinkingPaddleWidth(5));
  assert.ok(getShrinkingPaddleWidth(20) >= ARENA_CONSTANTS.PADDLE_BASE_WIDTH * 0.67);

  // Unlimited retries keep only the highest score for the day
  const first = upsertDailyBestEntry([], {
    name: 'ACE',
    score: 12000,
    stage: 3,
    maxCombo: 14,
    dayKey: '2026-12-30',
    modifiers: c1.modifiers.map((m) => m.id),
  });
  assert.equal(first.updated, true);
  assert.equal(first.isNewBest, true);

  const lower = upsertDailyBestEntry(first.entries, {
    name: 'ACE',
    score: 9000,
    stage: 2,
    maxCombo: 9,
    dayKey: '2026-12-30',
    modifiers: c1.modifiers.map((m) => m.id),
  });
  assert.equal(lower.updated, false);
  assert.equal(lower.entries[0].score, 12000);

  const higher = upsertDailyBestEntry(first.entries, {
    name: 'ACE',
    score: 21500,
    stage: 5,
    maxCombo: 28,
    dayKey: '2026-12-30',
    modifiers: c1.modifiers.map((m) => m.id),
  });
  assert.equal(higher.updated, true);
  assert.equal(higher.isNewBest, true);
  assert.equal(higher.entries.length, 1);
  assert.equal(higher.entries[0].score, 21500);

  // Offline share code round-trips and rejects tampering
  const code = encodeDailyShareCode({
    dayKey: '2026-12-30',
    name: 'ACE',
    score: 21500,
    stage: 5,
    maxCombo: 28,
  });
  const decoded = decodeDailyShareCode(code);
  assert.ok(decoded !== null);
  assert.equal(decoded?.score, 21500);
  assert.equal(decodeDailyShareCode(code.replace('21500', '99999')), null);
});

