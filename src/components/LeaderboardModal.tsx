import { useState } from 'react';
import { Check, Copy, Plus, X } from 'lucide-react';
import {
  decodeDailyShareCode,
  encodeDailyShareCode,
  getDailyChallenge,
  getUtcDateKey,
  loadDailyBoardMap,
  loadDailyEntries,
  saveDailyBoardMap,
  upsertDailyBestEntry,
} from '../game/dailyChallenge';
import type { LeaderboardEntry } from '../game/types';

type BoardTab = 'daily' | 'yesterday' | 'global';

interface LeaderboardModalProps {
  initialTab?: BoardTab;
  arcadeEntries: LeaderboardEntry[];
  dailyEntries: LeaderboardEntry[];
  callsign: string;
  onChangeCallsign: (name: string) => void;
  onDailyEntriesChange: (dayKey: string, entries: LeaderboardEntry[]) => void;
  onClose: () => void;
}

export function LeaderboardModal({
  initialTab = 'daily',
  arcadeEntries,
  dailyEntries,
  callsign,
  onChangeCallsign,
  onDailyEntriesChange,
  onClose,
}: LeaderboardModalProps) {
  const todayKey = getUtcDateKey(0);
  const yesterdayKey = getUtcDateKey(-1);
  const [tab, setTab] = useState<BoardTab>(initialTab);
  const [yesterdayEntries] = useState<LeaderboardEntry[]>(() => loadDailyEntries(yesterdayKey));
  const [shareCodeInput, setShareCodeInput] = useState('');
  const [shareMessage, setShareMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const todayConfig = getDailyChallenge(todayKey);
  const activeEntries =
    tab === 'daily' ? dailyEntries : tab === 'yesterday' ? yesterdayEntries : arcadeEntries;

  const selfDailyBest = dailyEntries.find((e) => e.isPlayer && e.source !== 'imported');

  const handleCopyMyCode = async () => {
    if (!selfDailyBest) return;
    const code = encodeDailyShareCode({
      dayKey: todayKey,
      name: callsign || selfDailyBest.name,
      score: selfDailyBest.score,
      stage: selfDailyBest.stage,
      maxCombo: selfDailyBest.maxCombo,
    });
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setShareMessage({ kind: 'ok', text: 'Result code copied to clipboard.' });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShareMessage({ kind: 'ok', text: code });
    }
  };

  const handleImportCode = () => {
    const decoded = decodeDailyShareCode(shareCodeInput);
    if (!decoded) {
      setShareMessage({ kind: 'error', text: 'Invalid result code. Check formatting and try again.' });
      return;
    }
    if (decoded.dayKey !== todayKey) {
      setShareMessage({ kind: 'error', text: `Code is from ${decoded.dayKey}, not today (${todayKey}).` });
      return;
    }
    const config = getDailyChallenge(todayKey);
    const res = upsertDailyBestEntry(dailyEntries, {
      name: decoded.name,
      score: decoded.score,
      stage: decoded.stage,
      maxCombo: decoded.maxCombo,
      dayKey: todayKey,
      modifiers: config.modifiers.map((m) => m.id),
      isPlayer: false,
      source: 'imported',
    });
    const map = loadDailyBoardMap();
    map[todayKey] = res.entries;
    saveDailyBoardMap(map);
    onDailyEntriesChange(todayKey, res.entries);
    setShareCodeInput('');
    setShareMessage({
      kind: 'ok',
      text: `Added ${decoded.name} (${decoded.score.toLocaleString()} pts) to today's standings.`,
    });
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03060e]/84"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="w-full max-w-xl rounded-xl bg-[#0b1222] border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-800 shrink-0">
          <div>
            <h2 id="leaderboard-title" className="font-display text-2xl font-bold text-white tracking-wide">
              Leaderboards
            </h2>
            <p className="text-xs text-slate-400">
              {tab === 'daily'
                ? `${todayKey} · ${todayConfig.modifiers.map((m) => m.name).join(' + ')}`
                : tab === 'yesterday'
                  ? `Archive · ${yesterdayKey}`
                  : 'Personal records · Standard Arcade'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Leaderboards"
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Board Tabs & Callsign */}
        <div className="px-6 py-3 bg-[#080e1c] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e172a]">
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'global', label: 'All-Time' },
              ] as Array<{ id: BoardTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setShareMessage(null);
                }}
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

          <div className="flex items-center gap-2">
            <label htmlFor="callsign-input" className="text-xs text-slate-400 whitespace-nowrap">
              Callsign
            </label>
            <input
              id="callsign-input"
              type="text"
              maxLength={10}
              value={callsign}
              onChange={(e) => onChangeCallsign(e.target.value.toUpperCase())}
              className="w-28 px-2.5 py-1.5 rounded-md bg-slate-900 border border-slate-700 text-xs font-mono font-semibold text-cyan-300 uppercase tracking-wider outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        {/* Scores Table or Honest Empty State */}
        <div className="flex-1 overflow-y-auto forge-scroll min-h-[220px]">
          {activeEntries.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="font-display text-lg font-semibold text-slate-200">
                No scores recorded yet
              </p>
              <p className="mt-1 text-sm text-slate-400 max-w-sm mx-auto">
                {tab === 'daily'
                  ? 'Finish a Daily Challenge run to set today’s benchmark, or import a friend’s result code below.'
                  : tab === 'yesterday'
                    ? 'No Daily Challenge runs were saved on this device yesterday.'
                    : 'Complete a Standard Arcade run to record your first personal high score.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-xs font-semibold text-slate-400">
                  <th className="py-2.5 pl-6 pr-2 w-12">Rank</th>
                  <th className="py-2.5 px-2">Player</th>
                  <th className="py-2.5 px-2 text-right">Stage</th>
                  <th className="py-2.5 px-2 text-right">Combo</th>
                  <th className="py-2.5 pl-2 pr-6 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {activeEntries.map((entry, idx) => (
                  <tr
                    key={entry.id}
                    className={entry.isPlayer ? 'bg-cyan-500/10' : undefined}
                  >
                    <td className="py-3 pl-6 pr-2 font-mono text-xs text-slate-400 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-2 text-sm font-semibold text-white">
                      <span>{entry.name}</span>
                      {entry.source === 'imported' && (
                        <span className="ml-2 text-xs font-normal text-slate-500">Friend</span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-xs text-slate-300 tabular-nums">
                      {entry.stage}
                    </td>
                    <td className="py-3 px-2 text-right font-mono text-xs text-amber-300 tabular-nums">
                      {entry.maxCombo}×
                    </td>
                    <td className="py-3 pl-2 pr-6 text-right font-mono text-sm font-semibold text-cyan-300 tabular-nums">
                      {entry.score.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Daily Friend Compare Bar */}
        {tab === 'daily' && (
          <div className="px-6 py-3.5 border-t border-slate-800 bg-[#080f1d] space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Paste friend result code (PB1:...)"
                value={shareCodeInput}
                onChange={(e) => setShareCodeInput(e.target.value)}
                aria-label="Friend Daily Challenge result code"
                className="flex-1 min-w-[200px] px-3 py-2 rounded-md bg-slate-900 border border-slate-700 text-xs font-mono text-slate-200 placeholder:text-slate-500 outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleImportCode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-700 bg-slate-800 text-xs font-semibold text-white hover:border-cyan-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Compare
              </button>
              {selfDailyBest && (
                <button
                  type="button"
                  onClick={handleCopyMyCode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-amber-500/50 text-xs font-semibold text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Code'}
                </button>
              )}
            </div>
            {shareMessage && (
              <p className={`text-xs font-mono break-all ${shareMessage.kind === 'error' ? 'text-rose-400' : 'text-cyan-300'}`}>
                {shareMessage.text}
              </p>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 px-6 py-3.5 border-t border-slate-800 bg-[#080e1c] shrink-0">
          <span className="text-xs text-slate-500">
            Stored on this device · Cloud sync disabled
          </span>
          <button
            type="button"
            onClick={onClose}
            className="game-btn-primary px-5 py-2 rounded-lg text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
