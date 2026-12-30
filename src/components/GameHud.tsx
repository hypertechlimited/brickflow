import { useEffect, useState } from 'react';
import { Gamepad2, Pause, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  touchControlsEnabled: boolean;
  onToggleTouchControls: () => void;
  onToggleFxEnhanced: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

function LifePrismSocket({ full }: { full: boolean }) {
  return (
    <svg viewBox="0 0 28 28" className="w-6 h-6" aria-hidden="true">
      <polygon
        points="14,2 25,9 25,19 14,26 3,19 3,9"
        fill={full ? '#0e7490' : '#0f172a'}
        stroke={full ? '#67e8f9' : '#334155'}
        strokeWidth="2"
      />
      {full ? (
        <>
          <polygon points="14,5 21,10 14,15 7,10" fill="#cffafe" fillOpacity="0.88" />
          <polygon points="14,15 21,10 21,18 14,23" fill="#06b6d4" />
        </>
      ) : (
        <polygon points="14,8 19,11 19,17 14,20 9,17 9,11" fill="none" stroke="#1e293b" strokeWidth="1.5" />
      )}
    </svg>
  );
}

export function GameHud({
  hud,
  touchControlsEnabled,
  onToggleTouchControls,
  onToggleFxEnhanced,
  onToggleMute,
  onTogglePause,
  onRestart,
}: GameHudProps) {
  const [bossGhostHp, setBossGhostHp] = useState(hud.boss?.hp ?? 0);

  useEffect(() => {
    if (!hud.boss) return;
    if (hud.boss.hp >= bossGhostHp) {
      setBossGhostHp(hud.boss.hp);
      return;
    }
    const id = window.setTimeout(() => {
      setBossGhostHp(hud.boss!.hp);
    }, 320);
    return () => window.clearTimeout(id);
  }, [hud.boss?.hp, hud.boss?.maxHp, bossGhostHp]);

  const bossPct = hud.boss ? Math.max(0, Math.min(100, (hud.boss.hp / hud.boss.maxHp) * 100)) : 0;
  const bossGhostPct = hud.boss ? Math.max(bossPct, Math.min(100, (bossGhostHp / hud.boss.maxHp) * 100)) : 0;
  const isDaily = hud.mode === 'daily';
  const hasMirror = hud.dailyModifiers.some((m) => m.id === 'mirror_controls');
  const displayBest = isDaily ? hud.dailyBestScore : hud.bestScore;

  const tierLabel =
    hud.starburstTier === 3
      ? 'Supernova'
      : hud.starburstTier === 2
        ? 'Prism Nova'
        : hud.starburstTier === 1
          ? 'Flare Cascade'
          : 'Combo';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        {/* Top-Left Score, Stage & Active Daily Rules */}
        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xs font-medium text-slate-400 hud-text-shadow">
              {isDaily ? 'Daily Score' : 'Score'}
            </span>
            <span
              data-testid="hud-score"
              className="font-display text-3xl sm:text-4xl font-bold leading-none text-white tabular-nums hud-text-shadow"
            >
              {hud.score.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-300 hud-text-shadow truncate">
            <span className="font-mono text-cyan-200 tabular-nums shrink-0">Stage {hud.stage}</span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
            <span className="hidden sm:inline text-slate-300 truncate">{hud.stageName}</span>
            <span aria-hidden="true" className="hidden sm:inline text-slate-500">·</span>
            <span className="hidden sm:inline font-mono tabular-nums text-slate-400 shrink-0">
              Best {displayBest.toLocaleString()}
            </span>
          </div>

          {isDaily && hud.dailyModifiers.length > 0 && (
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-amber-300 hud-text-shadow truncate">
              <span>{hud.dailyModifiers.map((m) => m.name).join(' · ')}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono tabular-nums">{hud.dailyScoreMultiplier.toFixed(2)}×</span>
              {hasMirror && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="font-semibold text-amber-200">Inverted</span>
                </>
              )}
            </div>
          )}

          {hud.combo > 1 && (
            <div className="mt-1 flex items-center gap-2">
              <span
                className={`font-display text-sm font-bold tabular-nums hud-text-shadow ${
                  hud.starburstTier >= 3
                    ? 'text-yellow-200'
                    : hud.starburstTier >= 2
                      ? 'text-amber-300'
                      : hud.starburstTier >= 1
                        ? 'text-cyan-300'
                        : 'text-slate-200'
                }`}
              >
                {hud.combo}× {tierLabel}
              </span>
              <div className="h-1 w-20 overflow-hidden rounded-full bg-slate-900/90">
                <div
                  className={`h-full transition-transform duration-100 origin-left ${
                    hud.starburstTier >= 2 ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.comboTimerRatio))})` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Top-Center Boss Bar or Active Power-Ups */}
        <div className="hidden md:flex flex-col items-center gap-2 min-w-[240px] max-w-[360px] flex-1 pt-0.5">
          {hud.boss && (
            <div className="w-full px-3 py-2 rounded-lg bg-[#090d1a]/90 border border-rose-500/40">
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                <span className="text-rose-300">{hud.boss.name}</span>
                <span className={hud.boss.attackPhase === 'telegraph' ? 'text-amber-300' : 'text-slate-400'}>
                  {hud.boss.attackLabel}
                </span>
              </div>
              <div className="relative h-2 w-full overflow-hidden rounded-sm bg-slate-900">
                <div
                  className="absolute inset-y-0 left-0 bg-amber-200/75 transition-all duration-300"
                  style={{ width: `${bossGhostPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-rose-500 transition-all duration-100"
                  style={{ width: `${bossPct}%` }}
                />
              </div>
            </div>
          )}

          {hud.activePowerUps.length > 0 && (
            <div className="flex items-center gap-2">
              {hud.activePowerUps.map((p) => (
                <div
                  key={p.kind}
                  className="flex flex-col gap-0.5 px-2.5 py-1 rounded bg-[#090d1a]/90 border border-slate-700/70 min-w-[78px]"
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span style={{ color: p.color }}>{p.label}</span>
                    <span className="font-mono text-slate-300 tabular-nums">{p.remaining.toFixed(1)}s</span>
                  </div>
                  <div className="h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full origin-left"
                      style={{
                        backgroundColor: p.color,
                        transform: `scaleX(${Math.max(0, Math.min(1, p.remaining / p.duration))})`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Right Lives & Decluttered Controls */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5" aria-label={`Lives: ${hud.lives} of ${hud.maxLives}`}>
            {Array.from({ length: hud.maxLives }).map((_, i) => (
              <LifePrismSocket key={i} full={i < hud.lives} />
            ))}
            {hud.shieldActive && (
              <span className="ml-1 font-mono text-xs font-semibold text-violet-300 hud-text-shadow">
                Shield
              </span>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleTouchControls();
              }}
              aria-label="Toggle touch controls"
              aria-pressed={touchControlsEnabled}
              title="Touch Controls"
              className={`flex items-center justify-center w-9 h-9 rounded-md border transition-colors cursor-pointer ${
                touchControlsEnabled
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                  : 'bg-[#0a1020]/90 border-slate-700/70 text-slate-300 hover:border-cyan-400 hover:text-cyan-300'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFxEnhanced();
              }}
              aria-label="Toggle Enhanced Post-FX"
              aria-pressed={hud.fxEnhanced}
              title={hud.fxEnhanced ? 'Post-FX: Enhanced' : 'Post-FX: Standard'}
              className={`hidden sm:flex items-center justify-center w-9 h-9 rounded-md border transition-colors cursor-pointer ${
                hud.fxEnhanced
                  ? 'bg-amber-500/15 border-amber-400/60 text-amber-200'
                  : 'bg-[#0a1020]/90 border-slate-700/70 text-slate-400 hover:border-cyan-400 hover:text-cyan-300'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute (M)"
              className="hidden sm:flex items-center justify-center w-9 h-9 rounded-md bg-[#0a1020]/90 border border-slate-700/70 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRestart();
              }}
              aria-label={isDaily ? 'Retry Daily Challenge' : 'Restart stage'}
              title={isDaily ? 'Retry Daily (R)' : 'Restart (R)'}
              className="hidden sm:flex items-center justify-center w-9 h-9 rounded-md bg-[#0a1020]/90 border border-slate-700/70 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label="Pause game"
              title="Pause (Esc)"
              className="flex items-center justify-center w-9 h-9 rounded-md bg-[#0a1020]/90 border border-slate-700/70 text-slate-200 hover:border-cyan-400 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom contextual launch hint */}
      {!touchControlsEnabled && (
        <div className="flex justify-center pb-0">
          {hud.ballAttached ? (
            <p className="text-xs font-semibold tracking-wide text-cyan-200 hud-text-shadow">
              Click or press Space to launch
            </p>
          ) : (
            <p className="text-xs text-slate-400/80 hud-text-shadow">
              Mouse or A-D Move{hasMirror ? ' (Inverted)' : ''} · Shift Dash · Space {hud.laserCharges > 0 ? 'Fire Lasers' : 'Launch'} · Esc Pause · M Mute
            </p>
          )}
        </div>
      )}
    </div>
  );
}
