import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Shuffle, Upload, X } from 'lucide-react';
import type { PatternType, ProceduralSkinConfig, SkinTarget } from '../game/types';
import { PRESET_SKINS, renderProceduralTextureCanvases } from '../game/proceduralSkins';

interface SkinForgeModalProps {
  activeSkin: ProceduralSkinConfig;
  onApplySkin: (config: ProceduralSkinConfig, target: SkinTarget) => void;
  onClose: () => void;
}

const PATTERNS: Array<{ id: PatternType; label: string }> = [
  { id: 'circuit', label: 'Circuit' },
  { id: 'hex', label: 'Hex Grid' },
  { id: 'voronoi', label: 'Voronoi' },
  { id: 'brushed', label: 'Brushed' },
  { id: 'synthgrid', label: 'Synth Grid' },
  { id: 'marble', label: 'Marble' },
];

const TARGETS: Array<{ id: SkinTarget; label: string }> = [
  { id: 'all', label: 'All Surfaces' },
  { id: 'paddle', label: 'Paddle' },
  { id: 'bricks', label: 'Bricks' },
  { id: 'arena', label: 'Arena' },
  { id: 'ball', label: 'Ball Glow' },
];

function PresetThumb({ preset }: { preset: ProceduralSkinConfig }) {
  const url = useMemo(() => {
    const { albedoCanvas } = renderProceduralTextureCanvases(preset, 128);
    return albedoCanvas.toDataURL('image/png');
  }, [preset]);

  return (
    <img
      src={url}
      alt={`${preset.name} texture preview`}
      className="w-full h-20 object-cover rounded border border-slate-700/80"
    />
  );
}

export function SkinForgeModal({ activeSkin, onApplySkin, onClose }: SkinForgeModalProps) {
  const [tab, setTab] = useState<'presets' | 'generator' | 'import'>('presets');
  const [draft, setDraft] = useState<ProceduralSkinConfig>(activeSkin);
  const [target, setTarget] = useState<SkinTarget>('all');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (tab !== 'generator' || !previewCanvasRef.current) return;
    const { albedoCanvas } = renderProceduralTextureCanvases(draft, 256);
    const ctx = previewCanvasRef.current.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 256);
      ctx.drawImage(albedoCanvas, 0, 0, 256, 256);
    }
  }, [draft, tab]);

  const updateDraft = (patch: Partial<ProceduralSkinConfig>) => {
    const next: ProceduralSkinConfig = { ...draft, ...patch, customImageUrl: undefined };
    setDraft(next);
    onApplySkin(next, target);
  };

  const handleRandomize = () => {
    const palettePairs = [
      { bg: '#070e1a', p: '#06b6d4', a: '#f43f5e', s: '#1d4ed8' },
      { bg: '#0b0a18', p: '#a855f7', a: '#22d3ee', s: '#4c1d95' },
      { bg: '#140b06', p: '#f97316', a: '#fde047', s: '#9a3412' },
      { bg: '#04120f', p: '#10b981', a: '#a3e635', s: '#065f46' },
      { bg: '#120618', p: '#ec4899', a: '#38bdf8', s: '#7e22ce' },
      { bg: '#11151d', p: '#e2e8f0', a: '#38bdf8', s: '#475569' },
    ];
    const pal = palettePairs[Math.floor(Math.random() * palettePairs.length)];
    const pat = PATTERNS[Math.floor(Math.random() * PATTERNS.length)].id;
    updateDraft({
      id: `custom-${Date.now()}`,
      name: 'Custom Forge',
      subtitle: `${pat} procedural`,
      pattern: pat,
      bgColor: pal.bg,
      primaryColor: pal.p,
      accentColor: pal.a,
      secondaryColor: pal.s,
      scale: 3 + Math.floor(Math.random() * 6),
      glow: Number((0.45 + Math.random() * 0.85).toFixed(2)),
      roughness: Number((0.12 + Math.random() * 0.48).toFixed(2)),
      metalness: Number((0.35 + Math.random() * 0.6).toFixed(2)),
      seed: Math.floor(Math.random() * 99999),
    });
  };

  const handleExportPng = () => {
    const { albedoCanvas } = renderProceduralTextureCanvases(draft, 1024);
    const link = document.createElement('a');
    link.download = `prism-break-${draft.pattern}-${draft.seed}.png`;
    link.href = albedoCanvas.toDataURL('image/png');
    link.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setUploadError('Please select a PNG, JPG, or WebP image file.');
      return;
    }
    setUploadError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setUploadError('Could not read image file.');
        return;
      }
      const imported: ProceduralSkinConfig = {
        ...draft,
        id: `imported-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 18),
        subtitle: 'Imported texture',
        customImageUrl: dataUrl,
      };
      setDraft(imported);
      onApplySkin(imported, target);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03060e]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="skin-forge-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-[#0b1222] border border-slate-700/80 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 id="skin-forge-title" className="font-display text-2xl font-bold text-white tracking-wide">
              Skin Forge
            </h2>
            <p className="text-xs text-slate-400">
              Procedural Three.js PBR textures &amp; custom external texture imports
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Skin Forge"
            className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-cyan-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs + Surface Target */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-slate-800/80 bg-[#080e1c]">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900">
            {([
              { id: 'presets', label: 'Presets' },
              { id: 'generator', label: 'Generator' },
              { id: 'import', label: 'Import Texture' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === t.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="skin-target" className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
              Target
            </label>
            <select
              id="skin-target"
              value={target}
              onChange={(e) => {
                const nextT = e.target.value as SkinTarget;
                setTarget(nextT);
                onApplySkin(draft, nextT);
              }}
              className="rounded-md bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
            >
              {TARGETS.map((tgt) => (
                <option key={tgt.id} value={tgt.id}>
                  {tgt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto forge-scroll p-6">
          {tab === 'presets' && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {PRESET_SKINS.map((preset) => {
                const selected = draft.id === preset.id && !draft.customImageUrl;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDraft(preset);
                      onApplySkin(preset, target);
                    }}
                    className={`group flex flex-col gap-2 p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-cyan-500/12 border-cyan-400'
                        : 'bg-slate-900/70 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <PresetThumb preset={preset} />
                    <div>
                      <div className="text-sm font-semibold text-white">{preset.name}</div>
                      <div className="text-[11px] text-slate-400">{preset.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'generator' && (
            <div className="grid grid-cols-1 md:grid-cols-[230px_1fr] gap-6">
              {/* Live preview */}
              <div className="flex flex-col gap-3">
                <canvas
                  ref={previewCanvasRef}
                  width={256}
                  height={256}
                  className="w-full aspect-square rounded-lg border border-slate-700 bg-slate-950"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleRandomize}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-100 hover:border-cyan-400 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    Randomize
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
                    title="Export 1024x1024 PNG"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PNG
                  </button>
                </div>
              </div>

              {/* Controls */}
              <div className="flex flex-col gap-4">
                <div>
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Pattern Algorithm
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PATTERNS.map((pat) => (
                      <button
                        key={pat.id}
                        type="button"
                        onClick={() => updateDraft({ pattern: pat.id })}
                        className={`py-1.5 px-2 rounded text-xs font-semibold border transition-colors cursor-pointer ${
                          draft.pattern === pat.id
                            ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {pat.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Color pickers */}
                <div className="grid grid-cols-4 gap-3">
                  {([
                    { key: 'primaryColor', label: 'Primary' },
                    { key: 'accentColor', label: 'Accent' },
                    { key: 'secondaryColor', label: 'Mid' },
                    { key: 'bgColor', label: 'Base' },
                  ] as const).map((c) => (
                    <label key={c.key} className="flex flex-col gap-1 text-[11px] text-slate-400">
                      <span>{c.label}</span>
                      <input
                        type="color"
                        value={draft[c.key]}
                        onChange={(e) => updateDraft({ [c.key]: e.target.value })}
                        className="w-full h-8 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                      />
                    </label>
                  ))}
                </div>

                {/* Sliders */}
                <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span className="flex justify-between text-slate-300">
                      <span>Scale</span>
                      <span className="font-mono tabular-nums text-cyan-300">{draft.scale}</span>
                    </span>
                    <input
                      type="range"
                      min={2}
                      max={10}
                      step={1}
                      value={draft.scale}
                      onChange={(e) => updateDraft({ scale: Number(e.target.value) })}
                      className="forge-slider"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span className="flex justify-between text-slate-300">
                      <span>Glow</span>
                      <span className="font-mono tabular-nums text-cyan-300">{draft.glow.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={draft.glow}
                      onChange={(e) => updateDraft({ glow: Number(e.target.value) })}
                      className="forge-slider"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span className="flex justify-between text-slate-300">
                      <span>Roughness</span>
                      <span className="font-mono tabular-nums text-cyan-300">{draft.roughness.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min={0.08}
                      max={0.92}
                      step={0.02}
                      value={draft.roughness}
                      onChange={(e) => updateDraft({ roughness: Number(e.target.value) })}
                      className="forge-slider"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs">
                    <span className="flex justify-between text-slate-300">
                      <span>Metalness</span>
                      <span className="font-mono tabular-nums text-cyan-300">{draft.metalness.toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={draft.metalness}
                      onChange={(e) => updateDraft({ metalness: Number(e.target.value) })}
                      className="forge-slider"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'import' && (
            <div className="flex flex-col items-center justify-center gap-4 py-6 px-4 rounded-xl border border-dashed border-slate-700 bg-slate-900/40 text-center">
              <Upload className="w-9 h-9 text-cyan-400" />
              <div className="max-w-md">
                <h3 className="text-base font-semibold text-white mb-1">
                  Import Texture From Any Free Tool
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Drop or upload a seamless PNG, JPG, or WebP texture generated in free tools like
                  Higgsfield, Blender, Material Maker, or exported from the Generator tab. It wraps
                  directly onto your selected 3D surface inside Three.js.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="game-btn-primary px-5 py-2.5 rounded-lg text-sm font-bold cursor-pointer"
              >
                Choose Texture Image
              </button>
              {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
              {draft.customImageUrl && (
                <div className="flex items-center gap-3 mt-2 p-2 rounded-lg bg-slate-950 border border-slate-700">
                  <img
                    src={draft.customImageUrl}
                    alt="Uploaded custom texture"
                    className="w-12 h-12 rounded object-cover"
                  />
                  <span className="text-xs text-slate-200 font-medium">
                    Active: {draft.name}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-slate-800 bg-[#080e1c]">
          <span className="text-xs text-slate-400">
            Active skin: <strong className="text-slate-100">{draft.name}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="game-btn-primary px-5 py-2 rounded-lg text-sm font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
