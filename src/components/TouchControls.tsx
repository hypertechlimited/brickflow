import { useRef, useState } from 'react';
import { Crosshair, Play, Zap } from 'lucide-react';

interface TouchControlsProps {
  ballAttached: boolean;
  laserCharges: number;
  dashCooldownRatio: number;
  onAxisChange: (axis: number) => void;
  onPrimaryAction: () => void;
  onDash: () => void;
}

const STICK_RADIUS = 44;

export function TouchControls({
  ballAttached,
  laserCharges,
  dashCooldownRatio,
  onAxisChange,
  onPrimaryAction,
  onDash,
}: TouchControlsProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobX, setKnobX] = useState(0);
  const [active, setActive] = useState(false);

  const updateFromClientX = (clientX: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const centerX = rect.left + rect.width * 0.5;
    const rawDx = clientX - centerX;
    const clamped = Math.max(-STICK_RADIUS, Math.min(STICK_RADIUS, rawDx));
    setKnobX(clamped);
    onAxisChange(clamped / STICK_RADIUS);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerIdRef.current = e.pointerId;
    setActive(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateFromClientX(e.clientX);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    pointerIdRef.current = null;
    setActive(false);
    setKnobX(0);
    onAxisChange(0);
  };

  const dashReady = dashCooldownRatio <= 0.02;
  const primaryLabel = ballAttached ? 'LAUNCH' : laserCharges > 0 ? 'FIRE' : 'PULSE';

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between px-5 pb-6 sm:px-8 sm:pb-8 select-none"
      aria-label="Touch game controls"
    >
      {/* Left: Virtual Analog Horizontal Thumbstick */}
      <div
        ref={padRef}
        role="slider"
        aria-label="Move paddle joystick"
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={Number((knobX / STICK_RADIUS).toFixed(2))}
        tabIndex={-1}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={`pointer-events-auto relative flex items-center justify-center w-32 h-16 rounded-full border touch-none cursor-grab active:cursor-grabbing transition-colors ${
          active
            ? 'bg-[#081529]/85 border-cyan-400/90'
            : 'bg-[#080f1e]/68 border-slate-500/50'
        }`}
      >
        {/* Directional chevron guides */}
        <span className="absolute left-3 text-xs font-bold text-slate-400/70 pointer-events-none">◀</span>
        <span className="absolute right-3 text-xs font-bold text-slate-400/70 pointer-events-none">▶</span>
        <div
          className={`w-12 h-12 rounded-full border-2 shadow-lg pointer-events-none ${
            active
              ? 'bg-cyan-400/85 border-white'
              : 'bg-cyan-500/65 border-cyan-200/80'
          }`}
          style={{
            transform: `translateX(${knobX}px)`,
            transition: active ? 'none' : 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />
      </div>

      {/* Right: Dash Boost + Tap-to-Shoot / Launch Buttons */}
      <div className="pointer-events-auto flex items-end gap-3">
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => {
            e.stopPropagation();
            onDash();
          }}
          aria-label="Paddle Dash Boost"
          className={`relative flex flex-col items-center justify-center w-14 h-14 rounded-full border touch-none transition-transform active:scale-92 cursor-pointer ${
            dashReady
              ? 'bg-amber-500/28 border-amber-300 text-amber-200'
              : 'bg-slate-900/65 border-slate-600/60 text-slate-500'
          }`}
        >
          <Zap className="w-5 h-5" />
          <span className="text-[9px] font-bold tracking-wider uppercase mt-0.5">Dash</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(e) => {
            e.stopPropagation();
            onPrimaryAction();
          }}
          aria-label={ballAttached ? 'Launch ball' : 'Fire laser'}
          className={`relative flex flex-col items-center justify-center w-20 h-20 rounded-full border-2 touch-none transition-transform active:scale-92 cursor-pointer ${
            ballAttached
              ? 'bg-cyan-500/40 border-cyan-200 text-white'
              : laserCharges > 0
                ? 'bg-rose-500/42 border-rose-300 text-rose-100'
                : 'bg-slate-800/72 border-cyan-400/70 text-cyan-200'
          }`}
        >
          {ballAttached ? (
            <Play className="w-6 h-6 fill-current" />
          ) : (
            <Crosshair className="w-6 h-6" />
          )}
          <span className="text-[10px] font-display font-bold tracking-wider uppercase mt-0.5">
            {primaryLabel}
          </span>
        </button>
      </div>
    </div>
  );
}
