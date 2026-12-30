import { useEffect, useState } from 'react';
import { Check, Lock, RefreshCw, X } from 'lucide-react';
import {
  ALL_CLEAR_BONUS_SHARDS,
  REROLL_COST_SHARDS,
  formatCountdown,
  getMsUntilNextUtcReset,
  type MissionStore,
} from '../game/missions';
import { TRAIL_PRESETS, type TrailLength, type TrailSettings } from '../game/trails';
import { ACHIEVEMENTS, TIER_META, type AchievementStore } from '../game/achievements';
import { AchievementIcon } from './AchievementToast';

export type VaultTab = 'challenges' | 'trails' | 'badges';

interface VaultModalProps {
  initialTab?: VaultTab;
  missionStore: MissionStore;
  trailSettings: TrailSettings;
  achievementStore: AchievementStore;
  onClaimMission: (missionId: string) => void;
  onClaimAll: () => void;
  onRerollMission: (missionId: string) => void;
  onSelectOrUnlockTrail: (presetId: string) => void;
  onUpdateTrailSettings: (patch: Partial<TrailSettings>) => void;
  onClose: () => void;
}

export function VaultModal({
  initialTab = 'challenges',
  missionStore,
  trailSettings,
  achievementStore,
  onClaimMission,
  onClaimAll,
  onRerollMission,
  onSelectOrUnlockTrail,
  onUpdateTrailSettings,
  onClose,
}: VaultModalProps) {
  const [tab, setTab] = useState<VaultTab>(initialTab);
  const [countdown, setCountdown] = useState(() => formatCountdown(getMsUntilNextUtcReset()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(formatCountdown(getMsUntilNextUtcReset()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const claimableCount = missionStore.missions.filter((m) => !m.claimed && m.progress >= m.target).length;
  const claimedCount = missionStore.missions.filter((m) => m.claimed).length;
  const unlockedCount = ACHIEVEMENTS.filter((a) => Boolean(achievementStore.unlocked[a.id])).length;

  const statItems = [
    { label: 'Bricks Broken', value: achievementStore.stats.totalBricksBroken.toLocaleString() },
    { label: 'Bosses Defeated', value: achievementStore.stats.bossesDefeated.toLocaleString() },
    { label: 'Best Combo', value: `${achievementStore.stats.bestCombo}×` },
    { label: 'Highest Stage', value: String(achievementStore.stats.highestStage) },
  ];

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03060e]/84"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-title"
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#0b1222] border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-800 shrink-0">
          <div>
            <h2 id="vault-title" className="font-display text-2xl font-bold text-white tracking-wide">
              Vault
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
              <span className="text-cyan-300">{missionStore.neonShards.toLocaleString()} Shards</span>
              <span aria-hidden="true">·</span>
              <span>{unlockedCount}/{ACHIEVEMENTS.length} Badges</span>
              {missionStore.streakDays > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300">{missionStore.streakDays}d Streak</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Resets {countdown}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Vault"
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Segmented Tabs */}
        <div className="px-6 py-3 bg-[#080e1c] border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e172a]">
            {(
              [
                { id: 'challenges', label: `Challenges (${claimedCount}/3)` },
                { id: 'trails', label: 'Trails' },
                { id: 'badges', label: 'Badges' },
              ] as Array<{ id: VaultTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  tab === item.id
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'challenges' && claimableCount > 0 && (
            <button
              type="button"
              onClick={onClaimAll}
              className="px-3.5 py-1.5 rounded-md bg-cyan-400 text-[#04101a] text-xs font-bold hover:bg-cyan-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Claim All ({claimableCount})
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto forge-scroll px-6 py-5 space-y-5">
          {tab === 'challenges' && (
            <>
              <div className="divide-y divide-slate-800/80 border-y border-slate-800/80">
                {missionStore.missions.map((m) => {
                  const pct = Math.min(100, (m.progress / m.target) * 100);
                  const complete = m.progress >= m.target;
                  const canReroll = !m.claimed && !complete && missionStore.neonShards >= REROLL_COST_SHARDS;

                  return (
                    <div key={m.id} className="py-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-400">
                            <span className="capitalize">{m.tier}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-cyan-300">+{m.rewardShards} Shards</span>
                          </div>
                          <h3 className={`mt-0.5 font-display text-lg font-bold ${m.claimed ? 'text-slate-500 line-through' : 'text-white'}`}>
                            {m.title}
                          </h3>
                          <p className="text-sm text-slate-400">{m.description}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 pt-1">
                          {!m.claimed && !complete && (
                            <button
                              type="button"
                              disabled={!canReroll}
                              onClick={() => onRerollMission(m.id)}
                              title={`Swap objective (${REROLL_COST_SHARDS} Shards)`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                                canReroll
                                  ? 'border-slate-700 text-slate-300 hover:border-cyan-400 cursor-pointer'
                                  : 'border-slate-800 text-slate-600 cursor-not-allowed'
                              }`}
                            >
                              <RefreshCw className="w-3 h-3" />
                              {REROLL_COST_SHARDS}
                            </button>
                          )}
                          {m.claimed ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                              <Check className="w-3.5 h-3.5" />
                              Done
                            </span>
                          ) : complete ? (
                            <button
                              type="button"
                              onClick={() => onClaimMission(m.id)}
                              className="px-3.5 py-1.5 rounded-md bg-cyan-400 text-[#04101a] text-xs font-bold hover:bg-cyan-300 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              Claim
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-slate-300 tabular-nums">
                              {m.progress.toLocaleString()}/{m.target.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="h-1 w-full bg-slate-900 overflow-hidden rounded-full">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: m.claimed ? '#475569' : complete ? '#22d3ee' : '#f59e0b',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Clear all 3 daily challenges for +{ALL_CLEAR_BONUS_SHARDS} bonus Shards</span>
                <span className="font-mono tabular-nums text-cyan-300">
                  {missionStore.allClearBonusClaimed ? 'Bonus claimed' : `${claimedCount}/3 complete`}
                </span>
              </div>
            </>
          )}

          {tab === 'trails' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {TRAIL_PRESETS.map((preset) => {
                  const owned = trailSettings.unlockedPresetIds.includes(preset.id);
                  const equipped = trailSettings.activePresetId === preset.id;
                  const canAfford = missionStore.neonShards >= preset.cost;

                  return (
                    <div
                      key={preset.id}
                      className={`rounded-lg border p-4 flex flex-col gap-3 transition-colors ${
                        equipped ? 'border-cyan-400/70 bg-cyan-500/8' : 'border-slate-800 bg-[#080f1d]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-white">{preset.name}</div>
                          <div className="text-xs text-slate-400">{preset.subtitle}</div>
                        </div>
                        {owned ? (
                          equipped ? (
                            <span className="text-xs font-semibold text-cyan-300">Active</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onSelectOrUnlockTrail(preset.id)}
                              className="px-3 py-1 rounded-md border border-slate-700 text-xs font-semibold text-white hover:border-cyan-400 cursor-pointer whitespace-nowrap"
                            >
                              Equip
                            </button>
                          )
                        ) : (
                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => onSelectOrUnlockTrail(preset.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-mono tabular-nums ${
                              canAfford
                                ? 'border-amber-500/60 text-amber-300 hover:bg-amber-500/15 cursor-pointer'
                                : 'border-slate-800 text-slate-600 cursor-not-allowed'
                            }`}
                          >
                            <Lock className="w-3 h-3" />
                            {preset.cost}
                          </button>
                        )}
                      </div>
                      <div
                        className="h-2 w-full rounded-full"
                        style={{
                          background: preset.rainbow
                            ? 'linear-gradient(90deg, #22d3ee, #f59e0b, #fb7185, #34d399)'
                            : `linear-gradient(90deg, ${preset.tailColor}, ${preset.headColor}, #ffffff)`,
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-slate-800 pt-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-300 mb-2">
                    <span>Trail Length</span>
                    <span className="font-mono text-cyan-300 capitalize">{trailSettings.length}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['short', 'normal', 'long'] as TrailLength[]).map((len) => (
                      <button
                        key={len}
                        type="button"
                        onClick={() => onUpdateTrailSettings({ length: len })}
                        className={`py-2 rounded-md border text-xs font-semibold capitalize transition-colors cursor-pointer ${
                          trailSettings.length === len
                            ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                            : 'border-slate-800 bg-[#080f1d] text-slate-400 hover:text-white'
                        }`}
                      >
                        {len}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                      <span>Dash Ribbon Intensity</span>
                      <span className="font-mono tabular-nums text-cyan-300">
                        {Math.round(trailSettings.ribbonIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.3"
                      max="1.6"
                      step="0.1"
                      value={trailSettings.ribbonIntensity}
                      onChange={(e) => onUpdateTrailSettings({ ribbonIntensity: Number(e.target.value) })}
                      className="forge-slider"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
                      <span>Spark Density</span>
                      <span className="font-mono tabular-nums text-cyan-300">
                        {Math.round(trailSettings.sparkDensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.3"
                      max="1.6"
                      step="0.1"
                      value={trailSettings.sparkDensity}
                      onChange={(e) => onUpdateTrailSettings({ sparkDensity: Number(e.target.value) })}
                      className="forge-slider"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'badges' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-slate-800 pb-5">
                {statItems.map((item) => (
                  <div key={item.label}>
                    <div className="text-xs text-slate-400">{item.label}</div>
                    <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACHIEVEMENTS.map((def) => {
                  const isUnlocked = Boolean(achievementStore.unlocked[def.id]);
                  const rawProg = Math.min(def.target, Math.max(0, def.progress(achievementStore.stats)));
                  const pct = Math.min(100, (rawProg / def.target) * 100);
                  const meta = TIER_META[def.tier];

                  return (
                    <div
                      key={def.id}
                      className="flex items-start gap-3 rounded-lg border border-slate-800/90 bg-[#080f1d] p-3.5"
                    >
                      <div
                        className="flex items-center justify-center w-9 h-9 rounded-md border shrink-0"
                        style={{
                          borderColor: isUnlocked ? meta.border : 'rgba(51, 65, 85, 0.7)',
                          color: isUnlocked ? meta.color : '#64748b',
                        }}
                      >
                        {isUnlocked ? (
                          <AchievementIcon icon={def.icon} className="w-4 h-4" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-sm font-semibold truncate ${isUnlocked ? 'text-white' : 'text-slate-300'}`}>
                            {def.title}
                          </span>
                          <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                            {rawProg.toLocaleString()}/{def.target.toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 leading-snug">{def.description}</p>
                        <div className="mt-2 h-1 w-full bg-slate-900 rounded-full overflow-hidden">
                          <div
                            className="h-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: isUnlocked ? meta.color : '#38bdf8',
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-slate-800 bg-[#080e1c] shrink-0">
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Runs {achievementStore.stats.gamesPlayed} · Flawless clears {achievementStore.stats.flawlessClears}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="game-btn-primary px-5 py-2 rounded-lg text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
