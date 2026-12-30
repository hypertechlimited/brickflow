import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, Copy, Layers, Palette, Play, Trophy } from 'lucide-react';
import { PrismBreakEngine } from './game/engine';
import {
  ACHIEVEMENTS,
  loadAchievementStore,
  type AchievementStore,
  type AchievementUnlockEvent,
} from './game/achievements';
import {
  claimMissionReward,
  formatCountdown,
  getMsUntilNextUtcReset,
  loadMissionStore,
  rerollDailyMission,
  saveMissionStore,
  type MissionStore,
} from './game/missions';
import {
  encodeDailyShareCode,
  getDailyChallenge,
  getUtcDateKey,
  loadDailyEntries,
} from './game/dailyChallenge';
import {
  getTrailPreset,
  loadTrailSettings,
  saveTrailSettings,
  type TrailSettings,
} from './game/trails';
import {
  ARENA_CONSTANTS,
  type FloatingCallout,
  type HudSnapshot,
  type LeaderboardEntry,
  type ProceduralSkinConfig,
  type SkinTarget,
} from './game/types';
import { loadCallsign, loadLeaderboard, saveCallsign } from './game/rules';
import { loadSavedSkin, saveSkinConfig } from './game/proceduralSkins';
import { TitleEmblem } from './components/TitleEmblem';
import { GameHud } from './components/GameHud';
import { TouchControls } from './components/TouchControls';
import { SkinForgeModal } from './components/SkinForgeModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { DailyBriefingModal } from './components/DailyBriefingModal';
import { VaultModal, type VaultTab } from './components/VaultModal';
import { AchievementToast } from './components/AchievementToast';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'arcade',
  score: 0,
  bestScore: 0,
  dailyBestScore: 0,
  dailyDayKey: null,
  dailySeedCode: null,
  dailyModifiers: [],
  dailyScoreMultiplier: 1,
  stage: 1,
  stageName: 'Neon Threshold',
  lives: ARENA_CONSTANTS.MAX_LIVES,
  maxLives: ARENA_CONSTANTS.MAX_LIVES,
  combo: 0,
  comboTimerRatio: 0,
  maxCombo: 0,
  starburstTier: 0,
  bricksLeft: 0,
  bricksTotal: 0,
  ballAttached: true,
  activePowerUps: [],
  shieldActive: false,
  boss: null,
  lastRunIsNewRecord: false,
  lastRunWasVictory: false,
  laserCharges: 0,
  dashCooldownRatio: 0,
  overdriveLevel: 0,
  unlockedCount: 0,
  totalAchievements: ACHIEVEMENTS.length,
  neonShards: 100,
  claimableMissions: 0,
  fxEnhanced: true,
  muted: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PrismBreakEngine | null>(null);

  const todayKey = useMemo(() => getUtcDateKey(0), []);
  const dailyConfig = useMemo(() => getDailyChallenge(todayKey), [todayKey]);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeSkin, setActiveSkin] = useState<ProceduralSkinConfig>(() => loadSavedSkin());
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(() => loadLeaderboard());
  const [dailyEntries, setDailyEntries] = useState<LeaderboardEntry[]>(() => loadDailyEntries(todayKey));
  const [callsign, setCallsign] = useState<string>(() => loadCallsign());
  const [showDaily, setShowDaily] = useState(false);
  const [showSkins, setShowSkins] = useState(false);
  const [showScores, setShowScores] = useState(false);
  const [scoreTab, setScoreTab] = useState<'daily' | 'yesterday' | 'global'>('daily');
  const [showVault, setShowVault] = useState(false);
  const [vaultTab, setVaultTab] = useState<VaultTab>('challenges');
  const [copiedCode, setCopiedCode] = useState(false);
  const [countdown, setCountdown] = useState(() => formatCountdown(getMsUntilNextUtcReset()));

  const [achievementStore, setAchievementStore] = useState<AchievementStore>(() => loadAchievementStore());
  const [missionStore, setMissionStore] = useState<MissionStore>(() => loadMissionStore());
  const [trailSettings, setTrailSettings] = useState<TrailSettings>(() => loadTrailSettings());
  const [toastQueue, setToastQueue] = useState<AchievementUnlockEvent[]>([]);
  const [activeToast, setActiveToast] = useState<AchievementUnlockEvent | null>(null);
  const [callouts, setCallouts] = useState<FloatingCallout[]>([]);
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 1024;
  });

  const anyModalOpen = showDaily || showSkins || showScores || showVault;

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(formatCountdown(getMsUntilNextUtcReset()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (activeToast || toastQueue.length === 0) return;
    const [next, ...rest] = toastQueue;
    setActiveToast(next);
    setToastQueue(rest);
    const id = window.setTimeout(() => {
      setActiveToast(null);
    }, 3600);
    return () => window.clearTimeout(id);
  }, [activeToast, toastQueue]);

  useEffect(() => {
    const syncTouchDefault = () => {
      if (window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 1024) {
        setShowTouchControls(true);
      }
    };
    window.addEventListener('resize', syncTouchDefault);
    return () => window.removeEventListener('resize', syncTouchDefault);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialSkin = loadSavedSkin();
    const engine = new PrismBreakEngine(container, initialSkin, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onLeaderboardUpdate: (entries) => setLeaderboard(entries),
      onDailyBoardUpdate: (dayKey, entries) => {
        if (dayKey === todayKey) setDailyEntries(entries);
      },
      onAchievementStoreUpdate: (store) => setAchievementStore(store),
      onAchievementUnlock: (evt) => setToastQueue((prev) => [...prev, evt]),
      onMissionStoreUpdate: (store) => setMissionStore(store),
      onMissionComplete: (mission) =>
        setToastQueue((prev) => [
          ...prev,
          {
            id: `mission-${mission.id}`,
            title: mission.title,
            description: `Challenge complete · Claim +${mission.rewardShards} Shards in Vault.`,
            tier: mission.tier === 'elite' ? 'prismatic' : mission.tier === 'tactical' ? 'gold' : 'bronze',
            icon: 'star',
            unlockedAt: new Date().toISOString(),
          },
        ]),
      onCallout: (c) => {
        setCallouts((prev) => [...prev.slice(-10), c]);
        window.setTimeout(() => {
          setCallouts((prev) => prev.filter((item) => item.id !== c.id));
        }, 780);
      },
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewGame(1);
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [todayKey]);

  const closeAllModals = useCallback(() => {
    setShowDaily(false);
    setShowSkins(false);
    setShowScores(false);
    setShowVault(false);
  }, []);

  const handleStartArcade = useCallback(() => {
    closeAllModals();
    engineRef.current?.startNewGame(1);
  }, [closeAllModals]);

  const handleStartDaily = useCallback(() => {
    closeAllModals();
    engineRef.current?.startDailyChallenge(todayKey);
  }, [closeAllModals, todayKey]);

  useEffect(() => {
    if (hud.phase !== 'title' || anyModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        handleStartArcade();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, anyModalOpen, handleStartArcade]);

  const handleApplySkin = useCallback((config: ProceduralSkinConfig, target: SkinTarget) => {
    setActiveSkin(config);
    saveSkinConfig(config);
    engineRef.current?.applySkin(config, target);
  }, []);

  const handleChangeCallsign = useCallback((name: string) => {
    setCallsign(name);
    saveCallsign(name);
    engineRef.current?.submitCallsign(name);
  }, []);

  const handleDailyEntriesChange = useCallback(
    (dayKey: string, entries: LeaderboardEntry[]) => {
      if (dayKey === todayKey) {
        setDailyEntries(entries);
        engineRef.current?.refreshDailyEntries(dayKey);
      }
    },
    [todayKey],
  );

  const handleOpenDaily = useCallback(() => {
    if (hud.phase === 'playing') engineRef.current?.togglePause();
    closeAllModals();
    setShowDaily(true);
  }, [hud.phase, closeAllModals]);

  const handleOpenSkins = useCallback(() => {
    if (hud.phase === 'playing') engineRef.current?.togglePause();
    closeAllModals();
    setShowSkins(true);
  }, [hud.phase, closeAllModals]);

  const handleOpenScores = useCallback(
    (tab: 'daily' | 'yesterday' | 'global' = hud.mode === 'daily' ? 'daily' : 'global') => {
      if (hud.phase === 'playing') engineRef.current?.togglePause();
      closeAllModals();
      setScoreTab(tab);
      setShowScores(true);
    },
    [hud.phase, hud.mode, closeAllModals],
  );

  const handleOpenVault = useCallback(
    (tab: VaultTab = 'challenges') => {
      if (hud.phase === 'playing') engineRef.current?.togglePause();
      closeAllModals();
      setVaultTab(tab);
      setShowVault(true);
    },
    [hud.phase, closeAllModals],
  );

  const handleClaimMission = useCallback((missionId: string) => {
    setMissionStore((prev) => {
      const { store } = claimMissionReward(prev, missionId);
      saveMissionStore(store);
      engineRef.current?.setMissionStore(store);
      return store;
    });
  }, []);

  const handleClaimAllMissions = useCallback(() => {
    setMissionStore((prev) => {
      let next = prev;
      for (const m of prev.missions) {
        if (!m.claimed && m.progress >= m.target) {
          next = claimMissionReward(next, m.id).store;
        }
      }
      saveMissionStore(next);
      engineRef.current?.setMissionStore(next);
      return next;
    });
  }, []);

  const handleRerollMission = useCallback((missionId: string) => {
    setMissionStore((prev) => {
      const { store, success } = rerollDailyMission(prev, missionId);
      if (!success) return prev;
      saveMissionStore(store);
      engineRef.current?.setMissionStore(store);
      return store;
    });
  }, []);

  const handleSelectOrUnlockTrail = useCallback(
    (presetId: string) => {
      const preset = getTrailPreset(presetId);
      if (trailSettings.unlockedPresetIds.includes(presetId)) {
        const next = { ...trailSettings, activePresetId: presetId };
        setTrailSettings(next);
        saveTrailSettings(next);
        engineRef.current?.setTrailSettings(next);
        return;
      }
      if (missionStore.neonShards < preset.cost) return;
      const nextStore = { ...missionStore, neonShards: missionStore.neonShards - preset.cost };
      setMissionStore(nextStore);
      saveMissionStore(nextStore);
      engineRef.current?.setMissionStore(nextStore);

      const nextTrails: TrailSettings = {
        ...trailSettings,
        activePresetId: presetId,
        unlockedPresetIds: [...trailSettings.unlockedPresetIds, presetId],
      };
      setTrailSettings(nextTrails);
      saveTrailSettings(nextTrails);
      engineRef.current?.setTrailSettings(nextTrails);
    },
    [missionStore, trailSettings],
  );

  const handleUpdateTrailSettings = useCallback((patch: Partial<TrailSettings>) => {
    setTrailSettings((prev) => {
      const next = { ...prev, ...patch };
      saveTrailSettings(next);
      engineRef.current?.setTrailSettings(next);
      return next;
    });
  }, []);

  const handleCopyDailyResult = useCallback(async () => {
    const selfBest = dailyEntries.find((e) => e.isPlayer && e.source !== 'imported');
    const score = selfBest ? Math.max(selfBest.score, hud.score) : hud.score;
    const stage = selfBest && selfBest.score >= hud.score ? selfBest.stage : hud.stage;
    const maxCombo = selfBest && selfBest.score >= hud.score ? selfBest.maxCombo : hud.maxCombo;
    const code = encodeDailyShareCode({
      dayKey: todayKey,
      name: callsign,
      score,
      stage,
      maxCombo,
    });
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  }, [dailyEntries, hud.score, hud.stage, hud.maxCombo, todayKey, callsign]);

  const selfDailyBestToday = dailyEntries
    .filter((e) => e.isPlayer && e.source !== 'imported')
    .reduce((m, e) => Math.max(m, e.score), 0);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#050811]">
      {/* Isolated Three.js WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Subtle screen-perimeter Overdrive glow frame (zero backdrop-filter) */}
      {hud.phase === 'playing' && hud.overdriveLevel > 0.12 && (
        <div
          className="pointer-events-none fixed inset-0 z-[5] transition-opacity duration-200"
          style={{
            opacity: hud.overdriveLevel * 0.65,
            boxShadow:
              hud.starburstTier >= 2
                ? 'inset 0 0 92px rgba(245, 158, 11, 0.24), inset 0 0 42px rgba(34, 211, 238, 0.24)'
                : 'inset 0 0 80px rgba(34, 211, 238, 0.22)',
          }}
        />
      )}

      {/* Floating 3D-projected score & starburst callouts */}
      {hud.phase === 'playing' && callouts.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-[15] overflow-hidden">
          {callouts.map((c) => (
            <span
              key={c.id}
              className={`animate-callout absolute font-display font-bold whitespace-nowrap hud-text-shadow ${
                c.large ? 'text-lg sm:text-xl tracking-wide' : 'text-xs sm:text-sm tabular-nums'
              }`}
              style={{
                left: `${c.xPct}%`,
                top: `${c.yPct}%`,
                color: c.color,
              }}
            >
              {c.text}
            </span>
          ))}
        </div>
      )}

      <AchievementToast event={activeToast} />

      {/* Clean Title Screen over unobstructed sweeping 3D arena */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-8 sm:p-12 lg:p-16">
          <div className="max-w-lg pt-2 sm:pt-6">
            <TitleEmblem />
            <p className="mt-4 text-sm sm:text-base text-slate-300/90 max-w-md hud-text-shadow leading-relaxed">
              Precision 3D brick-breaker with cascading combo starbursts, sentinel bosses every five stages,
              and a seeded Daily Challenge rotating two modifiers every midnight UTC.
            </p>

            <div className="pointer-events-auto mt-8 flex flex-col items-start gap-4">
              {/* Two Primary Mode Actions */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-start="true"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleStartArcade();
                  }}
                  className="game-btn-primary flex items-center gap-2.5 px-7 py-3.5 rounded-lg font-display text-base font-bold tracking-wide cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Play Arcade
                </button>

                <button
                  type="button"
                  onClick={handleOpenDaily}
                  className="flex items-center gap-2 px-6 py-3.5 rounded-lg bg-[#0b1222]/92 border border-amber-400/60 font-display text-base font-bold text-amber-300 hover:border-amber-300 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Calendar className="w-4 h-4" />
                  Daily Challenge
                </button>
              </div>

              {/* Quiet Single-Line Daily Summary (zero pills) */}
              <p className="text-xs text-slate-400 hud-text-shadow font-mono tabular-nums">
                {dailyConfig.dayKey} · {dailyConfig.modifiers.map((m) => m.name).join(' + ')} · Resets {countdown}
              </p>

              {/* Clean Secondary Navigation Row */}
              <div className="flex flex-wrap items-center gap-5 pt-1 text-sm font-medium text-slate-300 hud-text-shadow">
                <button
                  type="button"
                  onClick={() => handleOpenScores('daily')}
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trophy className="w-4 h-4 text-slate-400" />
                  Leaderboards
                </button>
                <button
                  type="button"
                  onClick={handleOpenSkins}
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Palette className="w-4 h-4 text-slate-400" />
                  Skin Forge
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenVault('challenges')}
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Layers className="w-4 h-4 text-slate-400" />
                  Vault
                  {hud.claimableMissions > 0 && (
                    <span className="font-mono text-xs text-cyan-300 tabular-nums">
                      ({hud.claimableMissions})
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-400 hud-text-shadow">
            <span>Mouse or A-D Move · Shift Dash · Space Launch &amp; Laser · Esc Pause · M Mute</span>
            <span className="hidden sm:inline font-mono tabular-nums text-slate-300">
              {missionStore.neonShards.toLocaleString()} Shards · High Score {hud.bestScore.toLocaleString()}
            </span>
          </div>
        </div>
      )}

      {/* Active Gameplay HUD */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <GameHud
          hud={hud}
          touchControlsEnabled={showTouchControls}
          onToggleTouchControls={() => setShowTouchControls((prev) => !prev)}
          onToggleFxEnhanced={() => engineRef.current?.toggleFxEnhanced()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onRestart={() =>
            hud.mode === 'daily'
              ? engineRef.current?.startDailyChallenge(todayKey)
              : engineRef.current?.startNewGame(hud.stage)
          }
        />
      )}

      {/* On-Screen Touch Controls */}
      {hud.phase === 'playing' && showTouchControls && !anyModalOpen && (
        <TouchControls
          ballAttached={hud.ballAttached}
          laserCharges={hud.laserCharges}
          dashCooldownRatio={hud.dashCooldownRatio}
          onAxisChange={(axis) => engineRef.current?.setVirtualAxis(axis)}
          onPrimaryAction={() => engineRef.current?.triggerPrimaryAction()}
          onDash={() => engineRef.current?.triggerDash()}
        />
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && !anyModalOpen && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#03060e]/74"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-[#0b1222] border border-slate-700/80 p-7 text-center shadow-2xl">
            <h2 id="pause-title" className="font-display text-3xl font-bold text-white tracking-wide">
              Paused
            </h2>
            <p className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
              {hud.mode === 'daily' ? 'Daily Challenge' : 'Arcade'} · Stage {hud.stage} · {hud.score.toLocaleString()} pts
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="game-btn-primary w-full py-3 rounded-lg font-display text-base font-bold cursor-pointer"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={() =>
                  hud.mode === 'daily'
                    ? engineRef.current?.startDailyChallenge(todayKey)
                    : engineRef.current?.startNewGame(hud.stage)
                }
                className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold text-slate-200 hover:border-cyan-400 cursor-pointer"
              >
                {hud.mode === 'daily' ? 'Retry Daily' : 'Restart Stage'}
              </button>
              <button
                type="button"
                onClick={() => handleOpenScores(hud.mode === 'daily' ? 'daily' : 'global')}
                className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold text-slate-200 hover:border-cyan-400 cursor-pointer"
              >
                Leaderboards
              </button>
              <button
                type="button"
                onClick={() => handleOpenVault('challenges')}
                className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold text-slate-200 hover:border-cyan-400 cursor-pointer"
              >
                Vault
              </button>
              <button
                type="button"
                onClick={handleOpenSkins}
                className="w-full py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm font-semibold text-slate-200 hover:border-cyan-400 cursor-pointer"
              >
                Skin Forge
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                Back to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stage Clear Modal */}
      {hud.phase === 'stage_clear' && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#03060e]/76"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[#0b1222] border border-cyan-500/45 p-7 text-center shadow-2xl">
            <p className="text-xs font-medium text-cyan-300">
              {hud.mode === 'daily' ? `Daily Challenge · ${todayKey}` : hud.stage % 5 === 0 ? 'Boss Defeated' : 'Stage Complete'}
            </p>
            <h2 id="clear-title" className="mt-1 font-display text-4xl font-bold text-white tracking-wide">
              Stage {hud.stage} Clear
            </h2>

            <div className="mt-6 grid grid-cols-3 gap-3 border-y border-slate-800 py-4">
              <div>
                <div className="text-xs text-slate-400">Score</div>
                <div className="mt-1 font-display text-xl font-bold text-white tabular-nums">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Best Combo</div>
                <div className="mt-1 font-display text-xl font-bold text-amber-300 tabular-nums">
                  {hud.maxCombo}×
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Next</div>
                <div className="mt-1 font-display text-xl font-bold text-cyan-300 tabular-nums">
                  {(hud.stage + 1) % 5 === 0 ? 'Boss' : `Stage ${hud.stage + 1}`}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={() => engineRef.current?.nextStage()}
                className="game-btn-primary w-full py-3 rounded-lg font-display text-base font-bold cursor-pointer"
              >
                Next Stage
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="w-full py-2 text-sm text-slate-400 hover:text-white cursor-pointer"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {hud.phase === 'gameover' && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-[#03060e]/80"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[#0b1222] border border-slate-700/80 p-7 text-center shadow-2xl">
            <p className="text-xs font-medium text-amber-300">
              {hud.mode === 'daily'
                ? hud.lastRunIsNewRecord
                  ? `New Daily Best · ${todayKey}`
                  : `Daily Challenge · Best ${hud.dailyBestScore.toLocaleString()}`
                : hud.lastRunIsNewRecord
                  ? 'New Personal Best'
                  : 'Run Ended'}
            </p>
            <h2 id="gameover-title" className="mt-1 font-display text-4xl font-bold text-white tracking-wide">
              Game Over
            </h2>

            <div className="mt-6 grid grid-cols-3 gap-3 border-y border-slate-800 py-4">
              <div>
                <div className="text-xs text-slate-400">Score</div>
                <div className="mt-1 font-display text-xl font-bold text-cyan-300 tabular-nums">
                  {hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Stage</div>
                <div className="mt-1 font-display text-xl font-bold text-white tabular-nums">
                  {hud.stage}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Best Combo</div>
                <div className="mt-1 font-display text-xl font-bold text-amber-300 tabular-nums">
                  {hud.maxCombo}×
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-3">
              <label htmlFor="gameover-callsign" className="text-xs text-slate-400">
                Callsign
              </label>
              <input
                id="gameover-callsign"
                type="text"
                maxLength={10}
                value={callsign}
                onChange={(e) => handleChangeCallsign(e.target.value.toUpperCase())}
                className="w-36 px-3 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs font-mono font-semibold text-cyan-300 uppercase tracking-widest outline-none focus:border-cyan-400"
              />
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={hud.mode === 'daily' ? handleStartDaily : handleStartArcade}
                className="game-btn-primary w-full py-3 rounded-lg font-display text-base font-bold cursor-pointer"
              >
                {hud.mode === 'daily' ? 'Retry Daily' : 'Play Again'}
              </button>
              <div className="flex gap-2">
                {hud.mode === 'daily' && (
                  <button
                    type="button"
                    onClick={handleCopyDailyResult}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-slate-900 border border-amber-500/45 text-xs font-semibold text-amber-300 hover:border-amber-300 cursor-pointer whitespace-nowrap"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedCode ? 'Copied' : 'Copy Code'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleOpenScores(hud.mode === 'daily' ? 'daily' : 'global')}
                  className="flex-1 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-cyan-400 cursor-pointer whitespace-nowrap"
                >
                  Standings
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToTitle()}
                  className="flex-1 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-slate-200 hover:border-cyan-400 cursor-pointer whitespace-nowrap"
                >
                  Title
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Daily Challenge Briefing Modal */}
      {showDaily && (
        <DailyBriefingModal
          config={dailyConfig}
          entries={dailyEntries}
          bestToday={selfDailyBestToday}
          onStartDaily={handleStartDaily}
          onOpenLeaderboard={() => handleOpenScores('daily')}
          onClose={() => setShowDaily(false)}
        />
      )}

      {/* Skin Forge Modal */}
      {showSkins && (
        <SkinForgeModal
          activeSkin={activeSkin}
          onApplySkin={handleApplySkin}
          onClose={() => setShowSkins(false)}
        />
      )}

      {/* Unified Leaderboards Modal */}
      {showScores && (
        <LeaderboardModal
          initialTab={scoreTab}
          arcadeEntries={leaderboard}
          dailyEntries={dailyEntries}
          callsign={callsign}
          onChangeCallsign={handleChangeCallsign}
          onDailyEntriesChange={handleDailyEntriesChange}
          onClose={() => setShowScores(false)}
        />
      )}

      {/* Unified Vault Modal (Challenges, Trails, Badges) */}
      {showVault && (
        <VaultModal
          initialTab={vaultTab}
          missionStore={missionStore}
          trailSettings={trailSettings}
          achievementStore={achievementStore}
          onClaimMission={handleClaimMission}
          onClaimAll={handleClaimAllMissions}
          onRerollMission={handleRerollMission}
          onSelectOrUnlockTrail={handleSelectOrUnlockTrail}
          onUpdateTrailSettings={handleUpdateTrailSettings}
          onClose={() => setShowVault(false)}
        />
      )}
    </div>
  );
}
