import { useEffect, useState } from 'react';
import { Play, Trophy, X } from 'lucide-react';
import { formatCountdown, getMsUntilNextUtcReset } from '../game/missions';
import type { DailyChallengeConfig, LeaderboardEntry } from '../game/types';

interface DailyBriefingModalProps {
  config: DailyChallengeConfig;
  entries: LeaderboardEntry[];
  bestToday: number;
  onStartDaily: () => void;
  onOpenLeaderboard: () => void;
  onClose: () => void;
}

export function DailyBriefingModal({
  config,
  entries,
  bestToday,
  onStartDaily,
  onOpenLeaderboard,
  onClose,
}: DailyBriefingModalProps) {
  const [countdown, setCountdown] = useState(() => formatCountdown(getMsUntilNextUtcReset()));

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(formatCountdown(getMsUntilNextUtcReset()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const topThree = entries.slice(0, 3);
  const bonusPct = Math.round((config.scoreMultiplier - 1) * 100);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03060e]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-briefing-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0b1222] border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
              <span className="text-amber-300 font-semibold">{config.dayKey}</span>
              <span aria-hidden="true">·</span>
              <span>{config.code}</span>
              <span aria-hidden="true">·</span>
              <span>Resets {countdown}</span>
            </div>
            <h2 id="daily-briefing-title" className="mt-1 font-display text-3xl font-bold text-white tracking-wide">
              Daily Challenge
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Daily Challenge"
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Dual Modifiers */}
        <div className="px-6 py-5 space-y-5">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
              <span className="font-semibold text-slate-200">Active Rules</span>
              <span className="font-mono tabular-nums text-amber-300">
                {config.scoreMultiplier.toFixed(2)}× Score (+{bonusPct}%)
              </span>
            </div>
            <div className="divide-y divide-slate-800/80 border-y border-slate-800/80">
              {config.modifiers.map((mod) => (
                <div key={mod.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-lg font-bold text-white" style={{ color: mod.accent }}>
                        {mod.name}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs text-slate-400">{mod.shortLabel}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-300 leading-relaxed">{mod.description}</p>
                  </div>
                  <span className="font-mono text-xs tabular-nums text-amber-300 shrink-0 pt-1">
                    +{Math.round(mod.scoreBonus * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Personal Best & Top 3 Preview */}
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">
              Unlimited retries · Only your highest score is kept today
            </span>
            <span className="font-mono tabular-nums text-white shrink-0 ml-3">
              Best {bestToday.toLocaleString()}
            </span>
          </div>

          {topThree.length > 0 && (
            <div className="border-t border-slate-800/80 pt-3.5">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                <span>Today&apos;s Standings (This Device &amp; Imported)</span>
                <button
                  type="button"
                  onClick={onOpenLeaderboard}
                  className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 cursor-pointer whitespace-nowrap"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  Full Board
                </button>
              </div>
              <div className="divide-y divide-slate-800/50 text-sm">
                {topThree.map((entry, idx) => (
                  <div key={entry.id} className="py-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-xs text-slate-500 tabular-nums w-4">{idx + 1}</span>
                      <span className="font-semibold text-white truncate">{entry.name}</span>
                      {entry.source === 'imported' && (
                        <span className="text-xs text-slate-500">Imported</span>
                      )}
                    </div>
                    <span className="font-mono tabular-nums text-amber-300 font-semibold">
                      {entry.score.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-800 bg-[#080e1c]">
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="px-4 py-2.5 rounded-lg border border-slate-700 text-sm font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Standings
          </button>
          <button
            type="button"
            onClick={onStartDaily}
            className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-amber-400 text-[#090d1a] hover:bg-amber-300 font-display text-base font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            Start Daily Run
          </button>
        </div>
      </div>
    </div>
  );
}
