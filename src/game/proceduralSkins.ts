import * as THREE from 'three';
import type { ProceduralSkinConfig } from './types';

export const PRESET_SKINS: ProceduralSkinConfig[] = [
  {
    id: 'neon-prism',
    name: 'Neon Prism',
    subtitle: 'Obsidian circuit traces',
    pattern: 'circuit',
    primaryColor: '#06b6d4',
    accentColor: '#f43f5e',
    secondaryColor: '#3b82f6',
    bgColor: '#08111f',
    scale: 5,
    glow: 0.95,
    roughness: 0.24,
    metalness: 0.72,
    seed: 104,
  },
  {
    id: 'cyber-emerald',
    name: 'Hex Matrix',
    subtitle: 'Carbon hex weave',
    pattern: 'hex',
    primaryColor: '#10b981',
    accentColor: '#22d3ee',
    secondaryColor: '#065f46',
    bgColor: '#05120f',
    scale: 6,
    glow: 0.85,
    roughness: 0.28,
    metalness: 0.68,
    seed: 217,
  },
  {
    id: 'magma-obsidian',
    name: 'Magma Core',
    subtitle: 'Voronoi molten veins',
    pattern: 'voronoi',
    primaryColor: '#f97316',
    accentColor: '#fde047',
    secondaryColor: '#991b1b',
    bgColor: '#160a06',
    scale: 5,
    glow: 1.15,
    roughness: 0.38,
    metalness: 0.45,
    seed: 412,
  },
  {
    id: 'liquid-chrome',
    name: 'Liquid Chrome',
    subtitle: 'Anisotropic brushed steel',
    pattern: 'brushed',
    primaryColor: '#e2e8f0',
    accentColor: '#38bdf8',
    secondaryColor: '#64748b',
    bgColor: '#131a26',
    scale: 7,
    glow: 0.45,
    roughness: 0.16,
    metalness: 0.94,
    seed: 519,
  },
  {
    id: 'synthwave-grid',
    name: 'Synth Horizon',
    subtitle: 'Laser grid scanlines',
    pattern: 'synthgrid',
    primaryColor: '#ec4899',
    accentColor: '#22d3ee',
    secondaryColor: '#7c3aed',
    bgColor: '#12071d',
    scale: 6,
    glow: 1.05,
    roughness: 0.22,
    metalness: 0.65,
    seed: 688,
  },
  {
    id: 'solar-marble',
    name: 'Solar Filigree',
    subtitle: 'Fluid gilded energy',
    pattern: 'marble',
    primaryColor: '#f59e0b',
    accentColor: '#fef08a',
    secondaryColor: '#78350f',
    bgColor: '#141008',
    scale: 4,
    glow: 0.78,
    roughness: 0.2,
    metalness: 0.85,
    seed: 903,
  },
];

export interface GeneratedTextureBundle {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  previewDataUrl: string;
  dispose: () => void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function createCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Draws the procedural pattern into albedo, emissive, and bump canvases.
 */
export function renderProceduralTextureCanvases(
  config: ProceduralSkinConfig,
  size = 512,
): {
  albedoCanvas: HTMLCanvasElement;
  emissiveCanvas: HTMLCanvasElement;
  bumpCanvas: HTMLCanvasElement;
} {
  const [albedoCanvas, aCtx] = createCanvas(size);
  const [emissiveCanvas, eCtx] = createCanvas(size);
  const [bumpCanvas, bCtx] = createCanvas(size);
  const rng = mulberry32(config.seed);

  // Fill bases
  aCtx.fillStyle = config.bgColor;
  aCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);

  const scale = Math.max(1, Math.min(12, config.scale));

  if (config.pattern === 'hex') {
    const hexR = size / (scale * 2.2);
    const dx = hexR * 1.5;
    const dy = hexR * Math.sqrt(3);

    for (let row = -1; row < size / dy + 2; row++) {
      for (let col = -1; col < size / dx + 2; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
        const lit = rng();
        const strokeColor = lit > 0.72 ? config.accentColor : config.primaryColor;
        const fillShade = lit > 0.5 ? config.secondaryColor : config.bgColor;

        const drawPoly = (ctx: CanvasRenderingContext2D, r: number) => {
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const ang = (Math.PI / 3) * i;
            const px = cx + Math.cos(ang) * r;
            const py = cy + Math.sin(ang) * r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        };

        drawPoly(aCtx, hexR * 0.9);
        aCtx.fillStyle = fillShade;
        aCtx.globalAlpha = lit > 0.65 ? 0.55 : 0.25;
        aCtx.fill();
        aCtx.globalAlpha = 1;
        aCtx.lineWidth = Math.max(1.5, hexR * 0.11);
        aCtx.strokeStyle = strokeColor;
        aCtx.stroke();

        drawPoly(eCtx, hexR * 0.9);
        eCtx.lineWidth = Math.max(1.5, hexR * 0.085);
        eCtx.strokeStyle = strokeColor;
        eCtx.globalAlpha = lit > 0.72 ? 1 : 0.45;
        eCtx.stroke();
        eCtx.globalAlpha = 1;

        drawPoly(bCtx, hexR * 0.88);
        bCtx.fillStyle = lit > 0.5 ? '#c8c8c8' : '#8a8a8a';
        bCtx.fill();
        bCtx.lineWidth = Math.max(2, hexR * 0.14);
        bCtx.strokeStyle = '#181818';
        bCtx.stroke();
      }
    }
  } else if (config.pattern === 'circuit') {
    // Subtle dark panel grid
    const cell = size / (scale * 2);
    aCtx.strokeStyle = config.secondaryColor;
    aCtx.globalAlpha = 0.22;
    aCtx.lineWidth = 1;
    for (let i = 0; i <= scale * 2; i++) {
      const p = i * cell;
      aCtx.beginPath();
      aCtx.moveTo(p, 0);
      aCtx.lineTo(p, size);
      aCtx.stroke();
      aCtx.beginPath();
      aCtx.moveTo(0, p);
      aCtx.lineTo(size, p);
      aCtx.stroke();
    }
    aCtx.globalAlpha = 1;

    // Crisp PCB traces + glowing nodes
    const traceCount = Math.round(scale * 11);
    for (let i = 0; i < traceCount; i++) {
      const isAccent = rng() > 0.68;
      const color = isAccent ? config.accentColor : config.primaryColor;
      let gx = Math.floor(rng() * scale * 2) * cell + cell * 0.5;
      let gy = Math.floor(rng() * scale * 2) * cell + cell * 0.5;
      const steps = 2 + Math.floor(rng() * 4);
      const lineW = Math.max(2, cell * (isAccent ? 0.13 : 0.1));

      const drawPath = (ctx: CanvasRenderingContext2D, w: number, col: string) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        let cx = gx;
        let cy = gy;
        for (let s = 0; s < steps; s++) {
          const dir = Math.floor(rng() * 4);
          const dist = (1 + Math.floor(rng() * 2)) * cell;
          if (dir === 0) cx += dist;
          else if (dir === 1) cx -= dist;
          else if (dir === 2) cy += dist;
          else cy -= dist;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        return [cx, cy] as const;
      };

      const savedSeed = rng();
      const [ex, ey] = drawPath(aCtx, lineW, color);
      drawPath(eCtx, lineW * 0.85, color);
      drawPath(bCtx, lineW * 1.4, '#dedede');

      // Node rings
      const nodeR = Math.max(3, cell * 0.18);
      for (const [nx, ny] of [[gx, gy], [ex, ey]]) {
        aCtx.fillStyle = config.bgColor;
        aCtx.beginPath();
        aCtx.arc(nx, ny, nodeR, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.strokeStyle = color;
        aCtx.lineWidth = 2;
        aCtx.stroke();

        eCtx.fillStyle = savedSeed > 0.4 ? color : '#000000';
        eCtx.beginPath();
        eCtx.arc(nx, ny, nodeR * 0.65, 0, Math.PI * 2);
        eCtx.fill();

        bCtx.fillStyle = '#ffffff';
        bCtx.beginPath();
        bCtx.arc(nx, ny, nodeR, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  } else if (config.pattern === 'voronoi') {
    const res = 128; // crisp fast cellular Voronoi scaled smoothly
    const ptsCount = Math.max(10, Math.round(scale * 4));
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < ptsCount; i++) {
      pts.push([rng() * res, rng() * res]);
    }
    const [tmpA, taCtx] = createCanvas(res);
    const [tmpE, teCtx] = createCanvas(res);
    const [tmpB, tbCtx] = createCanvas(res);
    const imgA = taCtx.createImageData(res, res);
    const imgE = teCtx.createImageData(res, res);
    const imgB = tbCtx.createImageData(res, res);

    const bg = hexToRgb(config.bgColor);
    const pCol = hexToRgb(config.primaryColor);
    const aCol = hexToRgb(config.accentColor);
    const sCol = hexToRgb(config.secondaryColor);

    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        let d1 = 1e9;
        let d2 = 1e9;
        for (let i = 0; i < pts.length; i++) {
          let dx = Math.abs(x - pts[i][0]);
          let dy = Math.abs(y - pts[i][1]);
          if (dx > res * 0.5) dx = res - dx;
          if (dy > res * 0.5) dy = res - dy;
          const d = Math.hypot(dx, dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
        const edge = d2 - d1;
        const idx = (y * res + x) * 4;
        const t = Math.max(0, Math.min(1, edge / 6.5));
        const glow = Math.pow(1 - t, 3.0);
        const core = Math.pow(1 - Math.max(0, Math.min(1, edge / 2.2)), 2.5);

        imgA.data[idx] = Math.min(255, bg[0] * t + sCol[0] * (1 - t) * 0.5 + pCol[0] * glow + aCol[0] * core);
        imgA.data[idx + 1] = Math.min(255, bg[1] * t + sCol[1] * (1 - t) * 0.5 + pCol[1] * glow + aCol[1] * core);
        imgA.data[idx + 2] = Math.min(255, bg[2] * t + sCol[2] * (1 - t) * 0.5 + pCol[2] * glow + aCol[2] * core);
        imgA.data[idx + 3] = 255;

        imgE.data[idx] = Math.min(255, pCol[0] * glow + aCol[0] * core);
        imgE.data[idx + 1] = Math.min(255, pCol[1] * glow + aCol[1] * core);
        imgE.data[idx + 2] = Math.min(255, pCol[2] * glow + aCol[2] * core);
        imgE.data[idx + 3] = 255;

        const bumpVal = Math.round(t * 210 + 25);
        imgB.data[idx] = bumpVal;
        imgB.data[idx + 1] = bumpVal;
        imgB.data[idx + 2] = bumpVal;
        imgB.data[idx + 3] = 255;
      }
    }
    taCtx.putImageData(imgA, 0, 0);
    teCtx.putImageData(imgE, 0, 0);
    tbCtx.putImageData(imgB, 0, 0);

    aCtx.imageSmoothingEnabled = true;
    eCtx.imageSmoothingEnabled = true;
    bCtx.imageSmoothingEnabled = true;
    aCtx.drawImage(tmpA, 0, 0, size, size);
    eCtx.drawImage(tmpE, 0, 0, size, size);
    bCtx.drawImage(tmpB, 0, 0, size, size);
  } else if (config.pattern === 'brushed') {
    const grad = aCtx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, config.bgColor);
    grad.addColorStop(0.5, config.secondaryColor);
    grad.addColorStop(1, config.primaryColor);
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    const lines = Math.round(240 + scale * 40);
    for (let i = 0; i < lines; i++) {
      const y = rng() * size;
      const alpha = 0.04 + rng() * 0.14;
      const bright = rng() > 0.5;
      aCtx.strokeStyle = bright ? '#ffffff' : config.bgColor;
      aCtx.globalAlpha = alpha;
      aCtx.lineWidth = 0.8 + rng() * 1.4;
      aCtx.beginPath();
      aCtx.moveTo(0, y);
      aCtx.lineTo(size, y + (rng() - 0.5) * 3);
      aCtx.stroke();

      bCtx.strokeStyle = bright ? '#c0c0c0' : '#404040';
      bCtx.globalAlpha = 0.45;
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(0, y);
      bCtx.lineTo(size, y);
      bCtx.stroke();
    }
    aCtx.globalAlpha = 1;
    bCtx.globalAlpha = 1;

    // Accent racing trim bars
    for (let i = 0; i < 3; i++) {
      const y = size * (0.2 + i * 0.3);
      aCtx.fillStyle = config.accentColor;
      aCtx.fillRect(0, y, size, 4 + scale * 0.6);
      eCtx.fillStyle = config.accentColor;
      eCtx.fillRect(0, y, size, 4 + scale * 0.6);
    }
  } else if (config.pattern === 'synthgrid') {
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, config.bgColor);
    grad.addColorStop(0.55, config.secondaryColor);
    grad.addColorStop(1, config.bgColor);
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, 0, size, size);

    const step = size / (scale * 2);
    for (let i = 0; i <= scale * 2; i++) {
      const pos = i * step;
      const isMajor = i % 2 === 0;
      const col = isMajor ? config.accentColor : config.primaryColor;
      aCtx.strokeStyle = col;
      aCtx.lineWidth = isMajor ? 3 : 1.5;
      aCtx.beginPath();
      aCtx.moveTo(pos, 0);
      aCtx.lineTo(pos, size);
      aCtx.stroke();
      aCtx.beginPath();
      aCtx.moveTo(0, pos);
      aCtx.lineTo(size, pos);
      aCtx.stroke();

      eCtx.strokeStyle = col;
      eCtx.lineWidth = isMajor ? 2.8 : 1.2;
      eCtx.beginPath();
      eCtx.moveTo(pos, 0);
      eCtx.lineTo(pos, size);
      eCtx.stroke();
      eCtx.beginPath();
      eCtx.moveTo(0, pos);
      eCtx.lineTo(size, pos);
      eCtx.stroke();

      bCtx.strokeStyle = '#ffffff';
      bCtx.lineWidth = isMajor ? 4 : 2;
      bCtx.beginPath();
      bCtx.moveTo(pos, 0);
      bCtx.lineTo(pos, size);
      bCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(0, pos);
      bCtx.lineTo(size, pos);
      bCtx.stroke();
    }

    // Subtle CRT scanlines
    aCtx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < size; y += 6) {
      aCtx.fillRect(0, y, size, 2);
    }
  } else if (config.pattern === 'marble') {
    const res = 128;
    const [tmpA, taCtx] = createCanvas(res);
    const [tmpE, teCtx] = createCanvas(res);
    const [tmpB, tbCtx] = createCanvas(res);
    const imgA = taCtx.createImageData(res, res);
    const imgE = teCtx.createImageData(res, res);
    const imgB = tbCtx.createImageData(res, res);

    const bg = hexToRgb(config.bgColor);
    const pCol = hexToRgb(config.primaryColor);
    const aCol = hexToRgb(config.accentColor);
    const sCol = hexToRgb(config.secondaryColor);
    const phase = rng() * Math.PI * 2;

    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const u = (x / res) * Math.PI * 2;
        const v = (y / res) * Math.PI * 2;
        const warp =
          Math.sin(u * 2 + phase) * 0.9 +
          Math.cos(v * 3 - phase) * 0.7 +
          Math.sin((u + v) * 2 + phase * 0.5) * 0.55;
        const wave = Math.sin(u * (1 + Math.floor(scale * 0.5)) + warp * 2.2);
        const vein = Math.pow(Math.max(0, 1 - Math.abs(wave)), 5.0);
        const mid = Math.pow(Math.max(0, 1 - Math.abs(wave)), 1.6);

        const idx = (y * res + x) * 4;
        imgA.data[idx] = Math.min(255, bg[0] + sCol[0] * mid * 0.5 + pCol[0] * vein * 0.9 + aCol[0] * Math.pow(vein, 3));
        imgA.data[idx + 1] = Math.min(255, bg[1] + sCol[1] * mid * 0.5 + pCol[1] * vein * 0.9 + aCol[1] * Math.pow(vein, 3));
        imgA.data[idx + 2] = Math.min(255, bg[2] + sCol[2] * mid * 0.5 + pCol[2] * vein * 0.9 + aCol[2] * Math.pow(vein, 3));
        imgA.data[idx + 3] = 255;

        imgE.data[idx] = Math.min(255, pCol[0] * vein + aCol[0] * Math.pow(vein, 2.5));
        imgE.data[idx + 1] = Math.min(255, pCol[1] * vein + aCol[1] * Math.pow(vein, 2.5));
        imgE.data[idx + 2] = Math.min(255, pCol[2] * vein + aCol[2] * Math.pow(vein, 2.5));
        imgE.data[idx + 3] = 255;

        const bv = Math.round(90 + mid * 80 + vein * 80);
        imgB.data[idx] = bv;
        imgB.data[idx + 1] = bv;
        imgB.data[idx + 2] = bv;
        imgB.data[idx + 3] = 255;
      }
    }
    taCtx.putImageData(imgA, 0, 0);
    teCtx.putImageData(imgE, 0, 0);
    tbCtx.putImageData(imgB, 0, 0);
    aCtx.drawImage(tmpA, 0, 0, size, size);
    eCtx.drawImage(tmpE, 0, 0, size, size);
    bCtx.drawImage(tmpB, 0, 0, size, size);
  }

  return { albedoCanvas, emissiveCanvas, bumpCanvas };
}

/**
 * Generates Three.js textures from a ProceduralSkinConfig (or wraps a user-uploaded custom image).
 */
export function buildTextureBundle(
  config: ProceduralSkinConfig,
  maxAnisotropy: number,
  size = 512,
): GeneratedTextureBundle {
  const { albedoCanvas, emissiveCanvas, bumpCanvas } = renderProceduralTextureCanvases(config, size);

  const setupTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.max(1, maxAnisotropy);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const map = setupTex(albedoCanvas, true);
  const emissiveMap = setupTex(emissiveCanvas, true);
  const bumpMap = setupTex(bumpCanvas, false);

  return {
    map,
    emissiveMap,
    bumpMap,
    previewDataUrl: albedoCanvas.toDataURL('image/png'),
    dispose: () => {
      map.dispose();
      emissiveMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Creates a reusable soft radial contact shadow / glow sprite texture.
 */
export function createRadialGlowTexture(innerHex: string, outerHex = 'rgba(0,0,0,0)', size = 128): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.35, innerHex);
  grad.addColorStop(1, outerHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Creates a sleek crisp perspective arena deck grid CanvasTexture.
 */
export function createArenaFloorTexture(accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = createCanvas(size);
  ctx.fillStyle = '#050914';
  ctx.fillRect(0, 0, size, size);

  const step = 64;
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.085;
  ctx.lineWidth = 1.25;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.22;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.globalAlpha = 1;

  // Crisp subtle intersection ticks
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.3;
  for (let x = 0; x <= size; x += step * 2) {
    for (let y = 0; y <= size; y += step * 2) {
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 6);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const SKIN_STORAGE_KEY = 'prism_break_skin_v1';

export function loadSavedSkin(): ProceduralSkinConfig {
  try {
    const raw = localStorage.getItem(SKIN_STORAGE_KEY);
    if (!raw) return PRESET_SKINS[0];
    const parsed = JSON.parse(raw) as ProceduralSkinConfig;
    if (parsed && parsed.pattern && parsed.primaryColor) return parsed;
    return PRESET_SKINS[0];
  } catch {
    return PRESET_SKINS[0];
  }
}

export function saveSkinConfig(config: ProceduralSkinConfig): void {
  try {
    // Don't persist huge base64 custom uploads if they risk exceeding quota
    const toStore = config.customImageUrl && config.customImageUrl.length > 300_000
      ? { ...config, customImageUrl: undefined }
      : config;
    localStorage.setItem(SKIN_STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota issues
  }
}
