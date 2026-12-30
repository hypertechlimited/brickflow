export type MissionMetric =
  | 'bricks_broken'
  | 'peak_combo'
  | 'power_smashes'
  | 'laser_kills'
  | 'bumper_hits'
  | 'explosions'
  | 'powerups'
  | 'stages_cleared'
  | 'run_score'
  | 'bosses_defeated';

export type MissionTier = 'standard' | 'tactical' | 'elite';

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  metric: MissionMetric;
  tier: MissionTier;
  target: number;
  progress: number;
  rewardShards: number;
  claimed: boolean;
}

export interface MissionStore {
  dateKey: string; // YYYY-MM-DD (UTC)
  neonShards: number;
  streakDays: number;
  lastStreakDate: string; // YYYY-MM-DD
  allClearBonusClaimed: boolean;
  missions: DailyMission[];
}

export interface MissionEventPayload {
  metric: MissionMetric;
  delta?: number;
  value?: number; // For peak metrics like peak_combo / run_score
}

interface MissionTemplate {
  key: string;
  title: string;
  desc: (target: number) => string;
  metric: MissionMetric;
  tier: MissionTier;
  target: number;
  reward: number;
}

const MISSION_TEMPLATES: MissionTemplate[] = [
  {
    key: 'shatter_run',
    title: 'Prism Demolition',
    desc: (t) => `Smash ${t} bricks across runs.`,
    metric: 'bricks_broken',
    tier: 'standard',
    target: 24,
    reward: 110,
  },
  {
    key: 'combo_spark',
    title: 'Chain Surge',
    desc: (t) => `Reach a ${t}x combo streak.`,
    metric: 'peak_combo',
    tier: 'tactical',
    target: 14,
    reward: 165,
  },
  {
    key: 'dash_striker',
    title: 'Velocity Breaker',
    desc: (t) => `Land ${t} Dash Power Smashes.`,
    metric: 'power_smashes',
    tier: 'tactical',
    target: 6,
    reward: 175,
  },
  {
    key: 'laser_sweep',
    title: 'Beam Sweep',
    desc: (t) => `Destroy ${t} bricks with Twin Lasers.`,
    metric: 'laser_kills',
    tier: 'tactical',
    target: 10,
    reward: 185,
  },
  {
    key: 'bumper_ricochet',
    title: 'Pinball Overclock',
    desc: (t) => `Hit gravity bumpers ${t} times.`,
    metric: 'bumper_hits',
    tier: 'standard',
    target: 12,
    reward: 130,
  },
  {
    key: 'nova_chain',
    title: 'Blast Specialist',
    desc: (t) => `Trigger ${t} explosive bricks.`,
    metric: 'explosions',
    tier: 'standard',
    target: 6,
    reward: 140,
  },
  {
    key: 'capsule_hunter',
    title: 'Drop Collector',
    desc: (t) => `Grab ${t} falling power-up capsules.`,
    metric: 'powerups',
    tier: 'standard',
    target: 5,
    reward: 120,
  },
  {
    key: 'stage_clearer',
    title: 'Sector Sweep',
    desc: (t) => `Clear ${t} arcade stages.`,
    metric: 'stages_cleared',
    tier: 'elite',
    target: 3,
    reward: 240,
  },
  {
    key: 'score_hunter',
    title: 'Neon Bounty',
    desc: (t) => `Score ${t.toLocaleString()}+ points in a run.`,
    metric: 'run_score',
    tier: 'elite',
    target: 18000,
    reward: 275,
  },
  {
    key: 'boss_contract',
    title: 'Sentinel Contract',
    desc: () => `Defeat a Sentinel Boss (Stage 5+).`,
    metric: 'bosses_defeated',
    tier: 'elite',
    target: 1,
    reward: 340,
  },
];

export const ALL_CLEAR_BONUS_SHARDS = 150;
export const REROLL_COST_SHARDS = 50;

export function getUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function getMsUntilNextUtcReset(now: Date = new Date()): number {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next - now.getTime());
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function instantiateTemplate(t: MissionTemplate, dateKey: string, slot: number): DailyMission {
  return {
    id: `${dateKey}-${slot}-${t.key}`,
    title: t.title,
    description: t.desc(t.target),
    metric: t.metric,
    tier: t.tier,
    target: t.target,
    progress: 0,
    rewardShards: t.reward,
    claimed: false,
  };
}

/**
 * Generates 3 deterministic daily missions (1 standard, 1 tactical, 1 elite) for the given UTC date key.
 */
export function generateDailyMissions(dateKey: string): DailyMission[] {
  const rng = makeRng(hashSeed(`prism-missions-${dateKey}`));
  const pickFrom = (tier: MissionTier): MissionTemplate => {
    const pool = MISSION_TEMPLATES.filter((t) => t.tier === tier);
    return pool[Math.floor(rng() * pool.length)];
  };

  return [
    instantiateTemplate(pickFrom('standard'), dateKey, 0),
    instantiateTemplate(pickFrom('tactical'), dateKey, 1),
    instantiateTemplate(pickFrom('elite'), dateKey, 2),
  ];
}

export function createInitialMissionStore(dateKey: string = getUtcDateKey()): MissionStore {
  return {
    dateKey,
    neonShards: 100, // Friendly starter stipend so players can immediately feel the bounty economy
    streakDays: 0,
    lastStreakDate: '',
    allClearBonusClaimed: false,
    missions: generateDailyMissions(dateKey),
  };
}

/**
 * Ensures missions rotate automatically when the 24-hour UTC clock crosses midnight.
 */
export function ensureFreshDailyMissions(store: MissionStore, nowDateKey: string = getUtcDateKey()): MissionStore {
  if (store.dateKey === nowDateKey && store.missions.length === 3) return store;
  return {
    ...store,
    dateKey: nowDateKey,
    allClearBonusClaimed: false,
    missions: generateDailyMissions(nowDateKey),
  };
}

/**
 * Pure progress updater returning the new store plus any missions that just crossed completion.
 */
export function applyMissionProgress(
  store: MissionStore,
  event: MissionEventPayload,
): { store: MissionStore; newlyCompleted: DailyMission[] } {
  const newlyCompleted: DailyMission[] = [];
  const missions = store.missions.map((m) => {
    if (m.metric !== event.metric || m.claimed) return m;
    const wasDone = m.progress >= m.target;
    const nextProgress =
      event.value !== undefined
        ? Math.min(m.target, Math.max(m.progress, Math.round(event.value)))
        : Math.min(m.target, m.progress + (event.delta ?? 1));
    if (nextProgress === m.progress) return m;
    const updated = { ...m, progress: nextProgress };
    if (!wasDone && updated.progress >= updated.target) {
      newlyCompleted.push(updated);
    }
    return updated;
  });
  return {
    store: { ...store, missions },
    newlyCompleted,
  };
}

function getPreviousDateKey(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Claims a completed daily mission reward and updates streak + all-clear bonus eligibility.
 */
export function claimMissionReward(
  store: MissionStore,
  missionId: string,
): { store: MissionStore; earned: number } {
  const target = store.missions.find((m) => m.id === missionId);
  if (!target || target.claimed || target.progress < target.target) {
    return { store, earned: 0 };
  }

  let earned = target.rewardShards;
  const missions = store.missions.map((m) => (m.id === missionId ? { ...m, claimed: true } : m));

  // Update daily streak once per day on first claimed contract
  let streakDays = store.streakDays;
  let lastStreakDate = store.lastStreakDate;
  if (lastStreakDate !== store.dateKey) {
    const yesterday = getPreviousDateKey(store.dateKey);
    streakDays = lastStreakDate === yesterday ? streakDays + 1 : 1;
    lastStreakDate = store.dateKey;
  }

  let allClearBonusClaimed = store.allClearBonusClaimed;
  if (!allClearBonusClaimed && missions.every((m) => m.claimed)) {
    allClearBonusClaimed = true;
    earned += ALL_CLEAR_BONUS_SHARDS;
  }

  return {
    store: {
      ...store,
      neonShards: store.neonShards + earned,
      streakDays,
      lastStreakDate,
      allClearBonusClaimed,
      missions,
    },
    earned,
  };
}

export function rerollDailyMission(
  store: MissionStore,
  missionId: string,
  rand: number = Math.random(),
): { store: MissionStore; success: boolean } {
  if (store.neonShards < REROLL_COST_SHARDS) return { store, success: false };
  const idx = store.missions.findIndex((m) => m.id === missionId);
  if (idx < 0 || store.missions[idx].claimed) return { store, success: false };

  const current = store.missions[idx];
  const existingMetrics = new Set(store.missions.map((m) => m.metric));
  const candidates = MISSION_TEMPLATES.filter(
    (t) => t.tier === current.tier && !existingMetrics.has(t.metric),
  );
  const fallback = MISSION_TEMPLATES.filter((t) => !existingMetrics.has(t.metric));
  const pool = candidates.length > 0 ? candidates : fallback;
  if (pool.length === 0) return { store, success: false };

  const picked = pool[Math.floor(Math.max(0, Math.min(0.9999, rand)) * pool.length)];
  const replacement = instantiateTemplate(picked, store.dateKey, idx + Date.now() % 100);
  const missions = [...store.missions];
  missions[idx] = replacement;

  return {
    store: {
      ...store,
      neonShards: store.neonShards - REROLL_COST_SHARDS,
      missions,
    },
    success: true,
  };
}

const MISSION_STORE_KEY = 'prism_break_missions_v1';

export function loadMissionStore(): MissionStore {
  const today = getUtcDateKey();
  try {
    const raw = localStorage.getItem(MISSION_STORE_KEY);
    if (!raw) return createInitialMissionStore(today);
    const parsed = JSON.parse(raw) as Partial<MissionStore>;
    const hydrated: MissionStore = {
      dateKey: typeof parsed.dateKey === 'string' ? parsed.dateKey : today,
      neonShards: Math.max(0, Number(parsed.neonShards ?? 100)),
      streakDays: Math.max(0, Number(parsed.streakDays ?? 0)),
      lastStreakDate: typeof parsed.lastStreakDate === 'string' ? parsed.lastStreakDate : '',
      allClearBonusClaimed: Boolean(parsed.allClearBonusClaimed),
      missions: Array.isArray(parsed.missions) ? parsed.missions : [],
    };
    return ensureFreshDailyMissions(hydrated, today);
  } catch {
    return createInitialMissionStore(today);
  }
}

export function saveMissionStore(store: MissionStore): void {
  try {
    localStorage.setItem(MISSION_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}
