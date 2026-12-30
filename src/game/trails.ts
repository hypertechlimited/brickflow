export type TrailLength = 'short' | 'normal' | 'long';

export interface TrailPreset {
  id: string;
  name: string;
  subtitle: string;
  cost: number; // Neon Shards (0 = free starter)
  headColor: string;
  tailColor: string;
  sparkColor: string;
  rainbow?: boolean;
}

export interface TrailSettings {
  activePresetId: string;
  unlockedPresetIds: string[];
  length: TrailLength;
  ribbonIntensity: number; // 0.3 to 1.6
  sparkDensity: number; // 0.3 to 1.6
}

export const TRAIL_PRESETS: TrailPreset[] = [
  {
    id: 'cyan_pulse',
    name: 'Cyan Pulse',
    subtitle: 'Crisp electric arc wake',
    cost: 0,
    headColor: '#67e8f9',
    tailColor: '#0284c7',
    sparkColor: '#22d3ee',
  },
  {
    id: 'solar_flare',
    name: 'Solar Flare',
    subtitle: 'Molten plasma stream',
    cost: 0,
    headColor: '#fde047',
    tailColor: '#ea580c',
    sparkColor: '#fb923c',
  },
  {
    id: 'prism_spectrum',
    name: 'Prism Spectrum',
    subtitle: 'Iridescent chroma ribbon',
    cost: 180,
    headColor: '#22d3ee',
    tailColor: '#ec4899',
    sparkColor: '#fde047',
    rainbow: true,
  },
  {
    id: 'cyber_sakura',
    name: 'Cyber Sakura',
    subtitle: 'Magenta neon petals',
    cost: 220,
    headColor: '#f9a8d4',
    tailColor: '#be185d',
    sparkColor: '#f472b6',
  },
  {
    id: 'emerald_matrix',
    name: 'Emerald Matrix',
    subtitle: 'High-speed vector stream',
    cost: 260,
    headColor: '#6ee7b7',
    tailColor: '#047857',
    sparkColor: '#34d399',
  },
  {
    id: 'void_supernova',
    name: 'Void Supernova',
    subtitle: 'Cosmic violet stardust',
    cost: 350,
    headColor: '#f5d0fe',
    tailColor: '#6d28d9',
    sparkColor: '#c084fc',
  },
];

export const TRAIL_LENGTH_COUNT: Record<TrailLength, number> = {
  short: 4,
  normal: 6,
  long: 10,
};

export function getTrailPreset(id: string): TrailPreset {
  return TRAIL_PRESETS.find((p) => p.id === id) ?? TRAIL_PRESETS[0];
}

const TRAIL_STORAGE_KEY = 'prism_break_trails_v1';

export function createDefaultTrailSettings(): TrailSettings {
  return {
    activePresetId: 'cyan_pulse',
    unlockedPresetIds: ['cyan_pulse', 'solar_flare'],
    length: 'normal',
    ribbonIntensity: 1.0,
    sparkDensity: 1.0,
  };
}

export function loadTrailSettings(): TrailSettings {
  try {
    const raw = localStorage.getItem(TRAIL_STORAGE_KEY);
    if (!raw) return createDefaultTrailSettings();
    const parsed = JSON.parse(raw) as Partial<TrailSettings>;
    const defaults = createDefaultTrailSettings();
    const unlocked = Array.isArray(parsed.unlockedPresetIds)
      ? Array.from(new Set([...defaults.unlockedPresetIds, ...parsed.unlockedPresetIds]))
      : defaults.unlockedPresetIds;
    const active =
      typeof parsed.activePresetId === 'string' && unlocked.includes(parsed.activePresetId)
        ? parsed.activePresetId
        : defaults.activePresetId;
    return {
      activePresetId: active,
      unlockedPresetIds: unlocked,
      length: parsed.length === 'short' || parsed.length === 'long' ? parsed.length : 'normal',
      ribbonIntensity: Math.max(0.3, Math.min(1.6, Number(parsed.ribbonIntensity ?? 1.0))),
      sparkDensity: Math.max(0.3, Math.min(1.6, Number(parsed.sparkDensity ?? 1.0))),
    };
  } catch {
    return createDefaultTrailSettings();
  }
}

export function saveTrailSettings(settings: TrailSettings): void {
  try {
    localStorage.setItem(TRAIL_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}
