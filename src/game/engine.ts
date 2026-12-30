import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PrismOverdriveShader } from './postFx';
import {
  ACHIEVEMENTS,
  evaluateNewUnlocks,
  loadAchievementStore,
  saveAchievementStore,
  type AchievementStore,
  type AchievementUnlockEvent,
} from './achievements';
import {
  applyMissionProgress,
  loadMissionStore,
  saveMissionStore,
  type DailyMission,
  type MissionEventPayload,
  type MissionStore,
} from './missions';
import {
  TRAIL_LENGTH_COUNT,
  getTrailPreset,
  loadTrailSettings,
  type TrailSettings,
} from './trails';
import {
  ARENA_CONSTANTS,
  type ActivePowerUpStatus,
  type BossAttackPhase,
  type BossKind,
  type BrickData,
  type BumperData,
  type DailyChallengeConfig,
  type DailyModifier,
  type FloatingCallout,
  type GameMode,
  type GamePhase,
  type HudSnapshot,
  type LeaderboardEntry,
  type PowerUpKind,
  type ProceduralSkinConfig,
  type SkinTarget,
  type StarburstTier,
} from './types';
import {
  POWERUP_META,
  applyMagnusCurve,
  buildStageBlueprint,
  circleIntersectsAabb,
  circleIntersectsCircle,
  computeBrickScore,
  computePaddleBounce,
  enforceBallVelocity,
  getStageBallSpeed,
  insertLeaderboardEntry,
  loadCallsign,
  loadLeaderboard,
  reflectVelocity,
  rollPowerUpKind,
  saveLeaderboard,
  xToStereoPan,
} from './rules';
import {
  buildDailyStageBlueprint,
  createSeededRng,
  getDailyChallenge,
  getShrinkingPaddleWidth,
  getUtcDateKey,
  hasModifier,
  hashStringFNV1a,
  loadDailyBoardMap,
  loadDailyEntries,
  rollDailyPowerUpKind,
  saveDailyBoardMap,
  upsertDailyBestEntry,
} from './dailyChallenge';
import {
  buildTextureBundle,
  createArenaFloorTexture,
  createRadialGlowTexture,
  type GeneratedTextureBundle,
} from './proceduralSkins';
import {
  buildArenaGroup,
  buildBallGroup,
  buildBossGroup,
  buildBumperGroup,
  buildPaddleGroup,
  buildPowerUpGroup,
  type ArenaRig,
  type BallRig,
  type BossRig,
  type BumperRig,
  type PaddleRig,
} from './meshBuilders';
import { arcadeAudio } from './audio';

interface BallEntity {
  x: number;
  z: number;
  vx: number;
  vz: number;
  spin: number;
  powerSmashTimer: number;
  attached: boolean;
  attachOffsetX: number;
  rig: BallRig;
  trail: Array<{ x: number; z: number }>;
}

interface BumperEntity {
  data: BumperData;
  rig: BumperRig;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface BrickEntity {
  data: BrickData;
  mesh: THREE.Mesh;
  mat: THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
}

interface PowerUpEntity {
  kind: PowerUpKind;
  x: number;
  z: number;
  vz: number;
  group: THREE.Group;
}

interface LaserEntity {
  x: number;
  z: number;
  vz: number;
  mesh: THREE.Mesh;
}

interface EnemyProjectileEntity {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
  mesh: THREE.Mesh;
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  rx: number;
  ry: number;
  color: THREE.Color;
}

interface BossState {
  kind: BossKind;
  name: string;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  vx: number;
  phase: number;
  attackPhase: BossAttackPhase;
  attackKind: 'barrage' | 'beam' | 'sweep';
  attackTimer: number;
  cooldownTimer: number;
  hitFlashTimer: number;
  rig: BossRig;
}

interface StarburstRaySlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  length: number;
  thickness: number;
  color: THREE.Color;
}

interface PendingStarburstWave {
  delay: number;
  x: number;
  y: number;
  z: number;
  tier: 1 | 2 | 3;
  rayCount: number;
  speed: number;
  colorHex: number;
  accentHex: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLeaderboardUpdate: (entries: LeaderboardEntry[]) => void;
  onDailyBoardUpdate?: (dayKey: string, entries: LeaderboardEntry[]) => void;
  onAchievementStoreUpdate?: (store: AchievementStore) => void;
  onAchievementUnlock?: (event: AchievementUnlockEvent) => void;
  onMissionStoreUpdate?: (store: MissionStore) => void;
  onMissionComplete?: (mission: DailyMission) => void;
  onCallout?: (callout: FloatingCallout) => void;
}

const PARTICLE_COUNT = 420;
const STARBURST_COUNT = 260;
const MAX_TRAIL_INSTANCES = 96;
const RIBBON_SEGMENTS = 20;
const _dummy = new THREE.Object3D();
const _tempColor = new THREE.Color();
const _tempColorB = new THREE.Color();
const _white = new THREE.Color(0xffffff);
const _sbDir = new THREE.Vector3();
const _sbUp = new THREE.Vector3(0, 1, 0);
const _sbQuat = new THREE.Quaternion();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class PrismBreakEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private overdrivePass: ShaderPass | null = null;
  private fxEnhanced = true;
  private chromaticSpike = 0;
  private overdriveLevel = 0;
  private isSoftwareGl: boolean;
  private maxAnisotropy: number;

  private arenaRig: ArenaRig;
  private paddleRig: PaddleRig;
  private glowTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;
  private ballLight: THREE.PointLight;
  private impactLight: THREE.PointLight;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private ballSpotLight: THREE.SpotLight;
  private paddleSpotLight: THREE.SpotLight;
  private impactLightTimer = 0;

  // Skin texture cache
  private skinBundle: GeneratedTextureBundle | null = null;
  private customTexture: THREE.Texture | null = null;
  private currentSkinConfig: ProceduralSkinConfig;
  private skinTarget: SkinTarget = 'all';

  // Particle InstancedMesh ring buffer
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Dedicated GPU Instanced Starburst Cascade system (10x / 20x / 30x)
  private starburstGeo: THREE.OctahedronGeometry;
  private starburstMat: THREE.MeshBasicMaterial;
  private starburstMesh: THREE.InstancedMesh;
  private starburstRays: StarburstRaySlot[] = [];
  private starburstCursor = 0;
  private starburstQueue: PendingStarburstWave[] = [];
  private starburstTier: StarburstTier = 0;
  private starburstPulseTimer = 0;
  private reducedMotion = false;

  // Trail InstancedMesh & Dynamic Neon Paddle Ribbon Emitter
  private trailMesh: THREE.InstancedMesh;
  private trailSettings: TrailSettings = loadTrailSettings();
  private ribbonGeo: THREE.BufferGeometry;
  private ribbonMat: THREE.MeshBasicMaterial;
  private ribbonMesh: THREE.Mesh;
  private ribbonPositions: Float32Array;
  private ribbonColors: Float32Array;
  private ribbonHistory: Array<{ x: number; z: number; halfW: number; energy: number }> = [];
  private ribbonSampleTimer = 0;

  // Shared geometries & materials
  private brickGeo: THREE.ExtrudeGeometry;
  private laserGeo: THREE.BoxGeometry;
  private laserMat: THREE.MeshBasicMaterial;
  private enemyProjGeo: THREE.SphereGeometry;
  private enemyProjMat: THREE.MeshStandardMaterial;

  // Dynamic entities
  private balls: BallEntity[] = [];
  private bricks: BrickEntity[] = [];
  private bumpers: BumperEntity[] = [];
  private shockwaves: ShockwaveRing[] = [];
  private powerUps: PowerUpEntity[] = [];
  private lasers: LaserEntity[] = [];
  private enemyProjectiles: EnemyProjectileEntity[] = [];
  private boss: BossState | null = null;

  // Core game state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'arcade';
  private dailyConfig: DailyChallengeConfig | null = null;
  private activeModifiers: DailyModifier[] = [];
  private dailyRng: (() => number) | null = null;
  private dailyEntries: LeaderboardEntry[] = [];
  private dailyBestScore = 0;
  private maxLives: number = ARENA_CONSTANTS.MAX_LIVES;
  private score = 0;
  private bestScore = 0;
  private stage = 1;
  private stageName = 'Neon Threshold';
  private lives: number = ARENA_CONSTANTS.MAX_LIVES;
  private combo = 0;
  private maxCombo = 0;
  private comboTimer = 0;
  private bricksTotal = 0;
  private lastRunIsNewRecord = false;
  private lastRunWasVictory = false;
  private leaderboard: LeaderboardEntry[] = [];
  private runRecorded = false;
  private achievementStore: AchievementStore = loadAchievementStore();
  private missionStore: MissionStore = loadMissionStore();
  private livesLostThisStage = 0;
  private powerUpsThisRun = 0;
  private nextCalloutId = 1;
  private lastCalloutTime = 0;
  private lastMilestoneCombo = 0;

  // Paddle & power-up state
  private paddleX = 0;
  private paddleTargetX = 0;
  private paddleVelX = 0;
  private paddleWidth: number = ARENA_CONSTANTS.PADDLE_BASE_WIDTH;
  private paddleSquashX = 1;
  private paddleSquashZ = 1;
  private usePointerSteering = false;

  private laserTimer = 0;
  private laserFireCooldown = 0;
  private laserCharges = 0;
  private wideTimer = 0;
  private novaTimer = 0;
  private slowTimer = 0;
  private shieldActive = false;

  // Paddle dash boost & virtual joystick
  private virtualAxisX = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private readonly dashDuration = 0.2;
  private readonly dashMaxCooldown = 1.45;
  private dashDirection = 1;

  // Timing & juice
  private frameId = 0;
  private disposed = false;
  private lastFrameTime = performance.now();
  private elapsedTime = 0;
  private hitstopTimer = 0;
  private shakeTrauma = 0;
  private cameraFovBoost = 0;
  private hudSyncTimer = 0;
  private stageSpawnElapsed = 0;

  // Input tracking
  private heldKeys = new Set<string>();
  private pointerDown = false;
  private resizeObserver: ResizeObserver;
  private camBasePos = new THREE.Vector3(0, 21.8, 22.0);
  private camBaseLook = new THREE.Vector3(0, 0.2, -0.4);
  private baseFov = 46;

  // Listeners bound once
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerUpBound: () => void;
  private onBlurBound: () => void;

  constructor(
    container: HTMLElement,
    initialSkin: ProceduralSkinConfig,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.currentSkinConfig = initialSkin;
    this.isSoftwareGl = detectSoftwareGl();
    this.reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    this.leaderboard = loadLeaderboard();
    this.bestScore = this.leaderboard.reduce((m, e) => Math.max(m, e.score), 0);
    const todayKey = getUtcDateKey();
    this.dailyConfig = getDailyChallenge(todayKey);
    this.dailyEntries = loadDailyEntries(todayKey);
    this.dailyBestScore = this.dailyEntries
      .filter((e) => e.isPlayer && e.source !== 'imported')
      .reduce((m, e) => Math.max(m, e.score), 0);

    // Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.dataset.testid = 'game-canvas';
    container.appendChild(this.renderer.domElement);

    // Scene & Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050c);
    this.scene.fog = new THREE.FogExp2(0x03050c, 0.0175);

    // Studio Environment Reflections (PMREM + RoomEnvironment) on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.52;
    pmrem.dispose();

    // Camera
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 140);
    this.camera.position.copy(this.camBasePos);
    this.camera.lookAt(this.camBaseLook);

    // Optional GPU Bloom + Dynamic Chromatic Aberration & Overdrive Vignette
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width * 0.5, height * 0.5),
        0.55,
        0.44,
        0.7,
      );
      this.composer.addPass(this.bloomPass);
      this.overdrivePass = new ShaderPass(PrismOverdriveShader);
      this.composer.addPass(this.overdrivePass);
    }

    // Balanced warm/cool lighting rig (1 shadow caster + hemisphere + rim + 2 dynamic ball/impact lights)
    this.hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f0b2a, 0.42);
    this.hemiLight.position.set(0, 26, 0);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1dc, 1.32);
    this.keyLight.position.set(9, 24, 14);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.left = -14;
      this.keyLight.shadow.camera.right = 14;
      this.keyLight.shadow.camera.top = 15;
      this.keyLight.shadow.camera.bottom = -15;
      this.keyLight.shadow.camera.near = 2;
      this.keyLight.shadow.camera.far = 52;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    this.rimLight.position.set(-10, 14, -18);
    this.scene.add(this.rimLight);

    // Spotlight Arena modifier dual tracking beams (disabled unless modifier active)
    this.ballSpotLight = new THREE.SpotLight(0x7dd3fc, 0, 28, Math.PI / 7.5, 0.52, 1.15);
    this.ballSpotLight.position.set(0, 12.5, 0);
    this.scene.add(this.ballSpotLight);
    this.scene.add(this.ballSpotLight.target);

    this.paddleSpotLight = new THREE.SpotLight(0xfde68a, 0, 22, Math.PI / 6.5, 0.58, 1.25);
    this.paddleSpotLight.position.set(0, 11.0, ARENA_CONSTANTS.PADDLE_Z + 1.5);
    this.scene.add(this.paddleSpotLight);
    this.scene.add(this.paddleSpotLight.target);

    this.ballLight = new THREE.PointLight(0x22d3ee, 4.2, 11, 1.8);
    this.ballLight.position.set(0, 1.4, 4);
    this.scene.add(this.ballLight);

    this.impactLight = new THREE.PointLight(0xfb923c, 0, 14, 1.5);
    this.impactLight.position.set(0, 1.8, -4);
    this.scene.add(this.impactLight);

    // Reusable radial textures
    this.glowTex = createRadialGlowTexture('rgba(255,255,255,0.95)', 'rgba(0,0,0,0)', 128);
    this.shadowTex = createRadialGlowTexture('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)', 64);

    // Build Arena & Paddle
    this.arenaRig = buildArenaGroup(this.maxAnisotropy, this.isSoftwareGl);
    this.scene.add(this.arenaRig.group);

    this.paddleRig = buildPaddleGroup(this.isSoftwareGl);
    this.paddleRig.group.position.set(0, 0, ARENA_CONSTANTS.PADDLE_Z);
    this.scene.add(this.paddleRig.group);

    // Shared Brick Geometry (beveled prism bar)
    const bShape = new THREE.Shape();
    const bw = ARENA_CONSTANTS.BRICK_WIDTH * 0.5;
    const bd = ARENA_CONSTANTS.BRICK_DEPTH * 0.5;
    const br = 0.09;
    bShape.moveTo(-bw + br, -bd);
    bShape.lineTo(bw - br, -bd);
    bShape.quadraticCurveTo(bw, -bd, bw, -bd + br);
    bShape.lineTo(bw, bd - br);
    bShape.quadraticCurveTo(bw, bd, bw - br, bd);
    bShape.lineTo(-bw + br, bd);
    bShape.quadraticCurveTo(-bw, bd, -bw, bd - br);
    bShape.lineTo(-bw, -bd + br);
    bShape.quadraticCurveTo(-bw, -bd, -bw + br, -bd);
    this.brickGeo = new THREE.ExtrudeGeometry(bShape, {
      depth: ARENA_CONSTANTS.BRICK_HEIGHT * 0.72,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.055,
      bevelSegments: 2,
    });
    this.brickGeo.rotateX(Math.PI / 2);
    this.brickGeo.center();

    // Shared Laser & Enemy Projectile geometries
    this.laserGeo = new THREE.BoxGeometry(0.14, 0.14, 0.95);
    this.laserMat = new THREE.MeshBasicMaterial({
      color: 0xfb7185,
      blending: THREE.AdditiveBlending,
    });
    this.enemyProjGeo = new THREE.SphereGeometry(0.32, 10, 10);
    this.enemyProjMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xf43f5e,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });

    // Pooled InstancedMesh particles (Zero GC)
    const pGeo = new THREE.OctahedronGeometry(0.16, 0);
    const pMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, PARTICLE_COUNT);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 1,
        rx: 0,
        ry: 0,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _white);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    // Pooled GPU Instanced Starburst Cascade Mesh (elongated faceted star-needle rays)
    this.starburstGeo = new THREE.OctahedronGeometry(0.22, 0);
    this.starburstMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.starburstMesh = new THREE.InstancedMesh(this.starburstGeo, this.starburstMat, STARBURST_COUNT);
    this.starburstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.starburstMesh.frustumCulled = false;
    for (let i = 0; i < STARBURST_COUNT; i++) {
      this.starburstRays.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        length: 1,
        thickness: 0.25,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.starburstMesh.setMatrixAt(i, _dummy.matrix);
      this.starburstMesh.setColorAt(i, _white);
    }
    this.starburstMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.starburstMesh);

    // Pooled Ball Trail InstancedMesh (per-instance color tinting for custom trail presets)
    const trailGeo = new THREE.SphereGeometry(ARENA_CONSTANTS.BALL_RADIUS * 0.78, 8, 8);
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.44,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.trailMesh = new THREE.InstancedMesh(trailGeo, trailMat, MAX_TRAIL_INSTANCES);
    this.trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trailMesh.frustumCulled = false;
    for (let i = 0; i < MAX_TRAIL_INSTANCES; i++) {
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
      this.trailMesh.setColorAt(i, _white);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.trailMesh);

    // Dynamic Neon Paddle Dash Ribbon (pre-allocated triangle strip, zero GC)
    this.ribbonPositions = new Float32Array(RIBBON_SEGMENTS * 2 * 3);
    this.ribbonColors = new Float32Array(RIBBON_SEGMENTS * 2 * 3);
    const ribbonIndices: number[] = [];
    for (let i = 0; i < RIBBON_SEGMENTS - 1; i++) {
      const v0 = i * 2;
      const v1 = v0 + 1;
      const v2 = v0 + 2;
      const v3 = v0 + 3;
      ribbonIndices.push(v0, v1, v2, v2, v1, v3);
    }
    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPositions, 3));
    this.ribbonGeo.setAttribute('color', new THREE.BufferAttribute(this.ribbonColors, 3));
    this.ribbonGeo.setIndex(ribbonIndices);
    this.ribbonMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, this.ribbonMat);
    this.ribbonMesh.frustumCulled = false;
    this.scene.add(this.ribbonMesh);
    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      this.ribbonHistory.push({ x: 0, z: ARENA_CONSTANTS.PADDLE_Z, halfW: 0.35, energy: 0 });
    }

    // Load initial stage & skin
    this.loadStage(1, false);
    this.applySkin(initialSkin, 'all');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = () => {
      this.pointerDown = false;
    };
    this.onBlurBound = () => {
      this.heldKeys.clear();
      this.pointerDown = false;
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onBlurBound);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Sync initial state
    this.syncBodyState();
    this.emitHud();
    this.callbacks.onLeaderboardUpdate(this.leaderboard);
    this.callbacks.onAchievementStoreUpdate?.(this.achievementStore);

    // Kick off render loop
    this.lastFrameTime = performance.now();
    this.loop();
  }

  public startNewGame(startStage = 1): void {
    arcadeAudio.unlock();
    this.mode = 'arcade';
    this.activeModifiers = [];
    this.dailyRng = null;
    this.maxLives = ARENA_CONSTANTS.MAX_LIVES;
    this.score = 0;
    this.lives = this.maxLives;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.lastMilestoneCombo = 0;
    this.starburstTier = 0;
    this.starburstQueue = [];
    this.lastRunIsNewRecord = false;
    this.lastRunWasVictory = false;
    this.runRecorded = false;
    this.livesLostThisStage = 0;
    this.powerUpsThisRun = 0;
    this.chromaticSpike = 0;
    this.overdriveLevel = 0;
    this.applyEnvironmentMood();
    this.updateCareerStats((s) => {
      s.gamesPlayed += 1;
      s.highestStage = Math.max(s.highestStage, startStage);
    });
    this.resetPowerUps();
    this.paddleX = 0;
    this.paddleTargetX = 0;
    this.paddleVelX = 0;
    this.heldKeys.clear();
    this.loadStage(startStage, true);
    this.phase = 'playing';
    this.syncBodyState();
    this.emitHud();
  }

  public startDailyChallenge(dayKey?: string): void {
    arcadeAudio.unlock();
    const resolvedDay = dayKey ?? getUtcDateKey();
    const config = getDailyChallenge(resolvedDay);
    this.mode = 'daily';
    this.dailyConfig = config;
    this.activeModifiers = [...config.modifiers];
    this.dailyRng = createSeededRng(hashStringFNV1a(`prism-daily-drops::${resolvedDay}`));
    this.dailyEntries = loadDailyEntries(resolvedDay);
    this.dailyBestScore = this.dailyEntries
      .filter((e) => e.isPlayer && e.source !== 'imported')
      .reduce((m, e) => Math.max(m, e.score), 0);

    const glassCannon = hasModifier(this.activeModifiers, 'glass_cannon');
    this.maxLives = glassCannon ? 1 : ARENA_CONSTANTS.MAX_LIVES;
    this.score = 0;
    this.lives = this.maxLives;
    this.combo = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.lastMilestoneCombo = 0;
    this.starburstTier = 0;
    this.starburstQueue = [];
    this.lastRunIsNewRecord = false;
    this.lastRunWasVictory = false;
    this.runRecorded = false;
    this.livesLostThisStage = 0;
    this.powerUpsThisRun = 0;
    this.chromaticSpike = 0;
    this.overdriveLevel = 0;
    this.applyEnvironmentMood();
    this.updateCareerStats((s) => {
      s.gamesPlayed += 1;
    });
    this.resetPowerUps();
    this.paddleX = 0;
    this.paddleTargetX = 0;
    this.paddleVelX = 0;
    this.heldKeys.clear();
    this.loadStage(1, true);
    this.phase = 'playing';
    this.syncBodyState();
    this.emitHud();
  }

  public nextStage(): void {
    arcadeAudio.unlock();
    this.livesLostThisStage = 0;
    this.resetPowerUps();
    this.loadStage(this.stage + 1, true);
    this.updateCareerStats((s) => {
      s.highestStage = Math.max(s.highestStage, this.stage);
    });
    this.phase = 'playing';
    this.syncBodyState();
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.heldKeys.clear();
      this.syncBodyState();
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameTime = performance.now();
      this.syncBodyState();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.mode = 'arcade';
    this.activeModifiers = [];
    this.dailyRng = null;
    this.maxLives = ARENA_CONSTANTS.MAX_LIVES;
    this.starburstTier = 0;
    this.starburstQueue = [];
    this.applyEnvironmentMood();
    this.heldKeys.clear();
    this.resetPowerUps();
    this.loadStage(1, false);
    this.syncBodyState();
    this.emitHud();
  }

  public launchBalls(): void {
    arcadeAudio.unlock();
    let launched = false;
    for (const ball of this.balls) {
      if (ball.attached) {
        const speed = this.getActiveBallSpeed() * (this.slowTimer > 0 ? 0.72 : 1);
        const angle = (Math.random() - 0.5) * 0.45 + (this.paddleVelX * 0.015);
        ball.vx = Math.sin(angle) * speed;
        ball.vz = -Math.cos(angle) * speed;
        ball.attached = false;
        launched = true;
      }
    }
    if (launched) {
      arcadeAudio.playPaddleHit(1.0, xToStereoPan(this.paddleX), false);
      this.spawnBurst(this.paddleX, 0.4, ARENA_CONSTANTS.PADDLE_Z - 0.5, 0x22d3ee, 10, 4.5);
      this.spawnShockwave(this.paddleX, ARENA_CONSTANTS.PADDLE_Z - 0.5, 0x22d3ee, 1.9);
      this.emitHud();
    }
  }

  private getActiveBallSpeed(): number {
    const base = getStageBallSpeed(this.stage);
    return hasModifier(this.activeModifiers, 'fast_ball')
      ? Math.min(ARENA_CONSTANTS.MAX_BALL_SPEED * 1.18, base * 1.22)
      : base;
  }

  private getBasePaddleWidth(): number {
    return hasModifier(this.activeModifiers, 'shrinking_paddle')
      ? getShrinkingPaddleWidth(this.stage)
      : ARENA_CONSTANTS.PADDLE_BASE_WIDTH;
  }

  private applyEnvironmentMood(): void {
    const spotlightOn = this.mode === 'daily' && hasModifier(this.activeModifiers, 'spotlight_arena');
    const glassOn = this.mode === 'daily' && hasModifier(this.activeModifiers, 'glass_cannon');
    const mirrorOn = this.mode === 'daily' && hasModifier(this.activeModifiers, 'mirror_controls');

    if (spotlightOn) {
      this.hemiLight.intensity = 0.09;
      this.keyLight.intensity = 0.22;
      this.rimLight.intensity = 0.14;
      this.scene.environmentIntensity = 0.12;
      this.ballSpotLight.intensity = 22;
      this.paddleSpotLight.intensity = 14;
    } else {
      this.hemiLight.intensity = 0.42;
      this.keyLight.intensity = 1.32;
      this.rimLight.intensity = 0.75;
      this.scene.environmentIntensity = 0.52;
      this.ballSpotLight.intensity = 0;
      this.paddleSpotLight.intensity = 0;
    }

    if (glassOn) {
      this.arenaRig.railGlowMat.color.set('#fb7185');
      this.arenaRig.railGlowMat.emissive.set('#f43f5e');
    } else if (mirrorOn) {
      this.arenaRig.railGlowMat.color.set('#fde047');
      this.arenaRig.railGlowMat.emissive.set('#f59e0b');
    } else {
      this.arenaRig.railGlowMat.color.set(this.currentSkinConfig.accentColor);
      this.arenaRig.railGlowMat.emissive.set(this.currentSkinConfig.primaryColor);
    }
  }

  public fireLasers(): void {
    if (this.phase !== 'playing') return;
    if (this.laserTimer <= 0 || this.laserFireCooldown > 0) return;
    arcadeAudio.unlock();
    this.laserFireCooldown = 0.24;
    this.laserCharges = Math.max(0, this.laserCharges - 2);
    const leftX = this.paddleX - this.paddleWidth * 0.34;
    const rightX = this.paddleX + this.paddleWidth * 0.34;
    for (const lx of [leftX, rightX]) {
      const m = new THREE.Mesh(this.laserGeo, this.laserMat);
      m.position.set(lx, 0.46, ARENA_CONSTANTS.PADDLE_Z - 0.7);
      this.scene.add(m);
      this.lasers.push({ x: lx, z: ARENA_CONSTANTS.PADDLE_Z - 0.7, vz: -28, mesh: m });
    }
    this.paddleSquashZ = 1.18;
    arcadeAudio.playLaser(xToStereoPan(this.paddleX));
    this.addTrauma(0.06);
  }

  public setVirtualAxis(axisX: number): void {
    const sign = hasModifier(this.activeModifiers, 'mirror_controls') ? -1 : 1;
    this.virtualAxisX = Math.max(-1, Math.min(1, axisX)) * sign;
    if (Math.abs(this.virtualAxisX) > 0.05) {
      this.usePointerSteering = false;
    }
  }

  public triggerPrimaryAction(): void {
    if (this.phase !== 'playing') return;
    arcadeAudio.unlock();
    if (this.balls.some((b) => b.attached)) {
      this.launchBalls();
    } else if (this.laserTimer > 0) {
      this.fireLasers();
    } else {
      this.triggerDash();
    }
  }

  public triggerDash(): void {
    if (this.phase !== 'playing' || this.dashCooldown > 0) return;
    arcadeAudio.unlock();
    const moveDir =
      this.virtualAxisX !== 0
        ? Math.sign(this.virtualAxisX)
        : this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA')
          ? -1
          : this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD')
            ? 1
            : this.paddleVelX !== 0
              ? Math.sign(this.paddleVelX)
              : 1;
    this.dashDirection = moveDir;
    this.dashTimer = this.dashDuration;
    this.dashCooldown = this.dashMaxCooldown;
    this.usePointerSteering = false;
    this.paddleSquashX = 1.24;
    this.paddleSquashZ = 0.78;
    this.addTrauma(0.1);
    arcadeAudio.playDash(xToStereoPan(this.paddleX));
    this.spawnBurst(this.paddleX - moveDir * 1.1, 0.36, ARENA_CONSTANTS.PADDLE_Z, 0xfbbf24, 14, 7.5);
    this.spawnShockwave(this.paddleX, ARENA_CONSTANTS.PADDLE_Z, 0xfbbf24, 2.2);
    this.emitHud();
  }

  private spawnShockwave(x: number, z: number, colorHex: number | string, maxScale = 2.4): void {
    const geo = new THREE.RingGeometry(0.28, 0.42, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.08, z);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, mat, life: 0, maxLife: 0.36, maxScale });
  }

  public toggleMute(): boolean {
    const muted = arcadeAudio.toggleMute();
    this.emitHud();
    return muted;
  }

  public toggleFxEnhanced(): boolean {
    this.fxEnhanced = !this.fxEnhanced;
    this.emitHud();
    return this.fxEnhanced;
  }

  public setTrailSettings(settings: TrailSettings): void {
    this.trailSettings = settings;
    const preset = getTrailPreset(settings.activePresetId);
    this.spawnBurst(this.paddleX, 0.45, ARENA_CONSTANTS.PADDLE_Z, preset.sparkColor, 14, 6.5);
  }

  public setMissionStore(store: MissionStore): void {
    this.missionStore = store;
    this.emitHud();
  }

  private recordMissionEvent(event: MissionEventPayload): void {
    const { store, newlyCompleted } = applyMissionProgress(this.missionStore, event);
    if (store === this.missionStore && newlyCompleted.length === 0) return;
    this.missionStore = store;
    saveMissionStore(store);
    this.callbacks.onMissionStoreUpdate?.(store);
    if (newlyCompleted.length > 0) {
      arcadeAudio.playAchievementUnlock();
      for (const m of newlyCompleted) {
        this.callbacks.onMissionComplete?.(m);
      }
      this.emitHud();
    }
  }

  private awardPassiveShards(amount: number, worldX: number, worldZ: number): void {
    if (amount <= 0) return;
    this.missionStore = { ...this.missionStore, neonShards: this.missionStore.neonShards + amount };
    saveMissionStore(this.missionStore);
    this.callbacks.onMissionStoreUpdate?.(this.missionStore);
    this.emitCallout(worldX, 1.5, worldZ, `+${amount} SHARDS`, '#67e8f9', true);
  }

  private updateCareerStats(mutate: (stats: AchievementStore['stats']) => void): void {
    const nextStats = { ...this.achievementStore.stats };
    mutate(nextStats);
    const { unlocked, newlyUnlocked } = evaluateNewUnlocks(nextStats, this.achievementStore.unlocked);
    this.achievementStore = { stats: nextStats, unlocked };
    saveAchievementStore(this.achievementStore);
    if (newlyUnlocked.length > 0) {
      arcadeAudio.playAchievementUnlock();
      this.callbacks.onAchievementStoreUpdate?.(this.achievementStore);
      for (const evt of newlyUnlocked) {
        this.callbacks.onAchievementUnlock?.(evt);
      }
      this.chromaticSpike = Math.min(1, this.chromaticSpike + 0.32);
    } else if (this.callbacks.onAchievementStoreUpdate) {
      // Throttled UI sync handled via modal open or milestone; keep immediate for consistency
      this.callbacks.onAchievementStoreUpdate(this.achievementStore);
    }
  }

  private emitCallout(x: number, y: number, z: number, text: string, color: string, large = false): void {
    if (!this.callbacks.onCallout) return;
    const now = performance.now();
    if (!large && now - this.lastCalloutTime < 90) return;
    this.lastCalloutTime = now;
    const proj = new THREE.Vector3(x, y, z).project(this.camera);
    if (proj.z < -1 || proj.z > 1) return;
    const xPct = THREE.MathUtils.clamp((proj.x * 0.5 + 0.5) * 100, 8, 92);
    const yPct = THREE.MathUtils.clamp((-proj.y * 0.5 + 0.5) * 100, 12, 84);
    this.callbacks.onCallout({
      id: this.nextCalloutId++,
      text,
      color,
      xPct,
      yPct,
      large,
    });
  }

  public getAchievementStore(): AchievementStore {
    return this.achievementStore;
  }

  public getLeaderboard(): LeaderboardEntry[] {
    return this.leaderboard;
  }

  public refreshDailyEntries(dayKey: string): void {
    if (this.dailyConfig?.dayKey === dayKey) {
      this.dailyEntries = loadDailyEntries(dayKey);
      this.dailyBestScore = this.dailyEntries
        .filter((e) => e.isPlayer && e.source !== 'imported')
        .reduce((m, e) => Math.max(m, e.score), 0);
    }
  }

  public submitCallsign(name: string): void {
    const clean = name.trim().toUpperCase().slice(0, 10) || 'PLAYER';
    if (!this.runRecorded) return;
    if (this.mode === 'daily' && this.dailyConfig) {
      const updated = this.dailyEntries.map((entry) =>
        entry.isPlayer && entry.source !== 'imported' ? { ...entry, name: clean } : entry,
      );
      this.dailyEntries = updated;
      const map = loadDailyBoardMap();
      map[this.dailyConfig.dayKey] = updated;
      saveDailyBoardMap(map);
      this.callbacks.onDailyBoardUpdate?.(this.dailyConfig.dayKey, updated);
      return;
    }
    const updated = this.leaderboard.map((entry) =>
      entry.isPlayer && entry.score === this.score ? { ...entry, name: clean } : entry,
    );
    this.leaderboard = updated;
    saveLeaderboard(updated);
    this.callbacks.onLeaderboardUpdate(updated);
  }

  public applySkin(config: ProceduralSkinConfig, target: SkinTarget = 'all'): void {
    this.currentSkinConfig = config;
    this.skinTarget = target;

    const applyTextureMaps = (tex: THREE.Texture, emissiveTex: THREE.Texture | null, bumpTex: THREE.Texture | null) => {
      const applyToPaddle = target === 'all' || target === 'paddle';
      const applyToBricks = target === 'all' || target === 'bricks';
      const applyToBall = target === 'all' || target === 'ball';
      const applyToArena = target === 'all' || target === 'arena';

      if (applyToPaddle) {
        this.paddleRig.bodyMat.map = tex;
        this.paddleRig.bodyMat.bumpMap = bumpTex;
        this.paddleRig.bodyMat.bumpScale = 0.06;
        this.paddleRig.bodyMat.emissiveMap = emissiveTex;
        this.paddleRig.bodyMat.emissive = new THREE.Color(config.primaryColor);
        this.paddleRig.bodyMat.emissiveIntensity = Math.max(0.45, config.glow * 0.95);
        this.paddleRig.bodyMat.roughness = config.roughness;
        this.paddleRig.bodyMat.metalness = config.metalness;
        this.paddleRig.bodyMat.color.setHex(0xffffff);
        this.paddleRig.bodyMat.needsUpdate = true;

        this.paddleRig.coreMat.color.set(config.accentColor);
        this.paddleRig.coreMat.emissive.set(config.primaryColor);
      }

      if (applyToArena) {
        this.arenaRig.railGlowMat.color.set(config.accentColor);
        this.arenaRig.railGlowMat.emissive.set(config.primaryColor);
        this.arenaRig.railGlowMat.emissiveIntensity = Math.max(0.9, config.glow * 1.85);
        if (target === 'arena') {
          this.arenaRig.deckMat.map = tex;
        } else {
          const prevDeckMap = this.arenaRig.deckMat.map;
          const cleanGrid = createArenaFloorTexture(config.primaryColor, this.maxAnisotropy);
          this.arenaRig.deckMat.map = cleanGrid;
          if (prevDeckMap && prevDeckMap !== this.skinBundle?.map && prevDeckMap !== this.customTexture) {
            prevDeckMap.dispose();
          }
        }
        this.arenaRig.deckMat.roughness = 0.28;
        this.arenaRig.deckMat.metalness = 0.62;
        this.arenaRig.deckMat.color.setHex(0xffffff);
        this.arenaRig.deckMat.needsUpdate = true;
      }

      if (applyToBricks) {
        for (const b of this.bricks) {
          // Keep full skin map only when user specifically targets Bricks; otherwise keep vivid jewel colors with skin bump texture
          b.mat.map = target === 'bricks' ? tex : null;
          b.mat.bumpMap = bumpTex;
          b.mat.bumpScale = 0.05;
          b.mat.emissiveMap = target === 'bricks' ? emissiveTex : null;
          b.mat.roughness = Math.max(0.12, Math.min(0.32, config.roughness));
          b.mat.metalness = b.data.kind === 'armored' ? 0.78 : 0.25;
          b.mat.emissive.copy(b.baseColor);
          b.mat.emissiveIntensity = b.data.kind === 'explosive' ? 1.08 : b.data.kind === 'prism' ? 0.92 : 0.68;
          b.mat.color.copy(b.baseColor);
          b.mat.needsUpdate = true;
        }
      }

      if (applyToBall) {
        for (const ball of this.balls) {
          ball.rig.coreMat.emissive.set(config.accentColor);
          (ball.rig.haloSprite.material as THREE.SpriteMaterial).color.set(config.primaryColor);
        }
        this.ballLight.color.set(config.primaryColor);
      }
    };

    // Dispose old skin bundle
    if (this.skinBundle) {
      this.skinBundle.dispose();
      this.skinBundle = null;
    }

    if (config.customImageUrl) {
      const img = new Image();
      img.onload = () => {
        if (this.disposed) return;
        if (this.customTexture) this.customTexture.dispose();
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = this.maxAnisotropy;
        tex.needsUpdate = true;
        this.customTexture = tex;
        applyTextureMaps(tex, null, null);
      };
      img.src = config.customImageUrl;
      return;
    }

    const bundle = buildTextureBundle(config, this.maxAnisotropy, this.isSoftwareGl ? 256 : 512);
    this.skinBundle = bundle;
    applyTextureMaps(bundle.map, bundle.emissiveMap, bundle.bumpMap);
  }

  private resetPowerUps(): void {
    this.laserTimer = 0;
    this.laserCharges = 0;
    this.wideTimer = 0;
    this.novaTimer = 0;
    this.slowTimer = 0;
    this.shieldActive = false;
    this.paddleWidth = this.getBasePaddleWidth();
    this.arenaRig.shieldBarrier.visible = false;
    this.arenaRig.shieldBarrierMat.opacity = 0;
  }

  private clearDynamicEntities(): void {
    for (const b of this.bricks) {
      this.scene.remove(b.mesh);
      b.mat.dispose();
    }
    this.bricks = [];

    for (const ball of this.balls) {
      this.scene.remove(ball.rig.group);
    }
    this.balls = [];

    for (const p of this.powerUps) {
      this.scene.remove(p.group);
    }
    this.powerUps = [];

    for (const l of this.lasers) {
      this.scene.remove(l.mesh);
    }
    this.lasers = [];

    for (const ep of this.enemyProjectiles) {
      this.scene.remove(ep.mesh);
    }
    this.enemyProjectiles = [];

    for (const b of this.bumpers) {
      this.scene.remove(b.rig.group);
    }
    this.bumpers = [];

    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      sw.mat.dispose();
    }
    this.shockwaves = [];

    if (this.boss) {
      this.scene.remove(this.boss.rig.group);
      this.boss = null;
    }
  }

  private loadStage(stageNum: number, attachBall: boolean): void {
    this.clearDynamicEntities();
    this.stage = stageNum;
    this.stageSpawnElapsed = 0;
    this.paddleWidth = this.getBasePaddleWidth();
    const blueprint =
      this.mode === 'daily' && this.dailyConfig
        ? buildDailyStageBlueprint(stageNum, this.dailyConfig.dayKey)
        : buildStageBlueprint(stageNum);
    this.stageName = blueprint.name;
    this.bricksTotal = blueprint.bricks.length;

    // Create bricks
    for (const bd of blueprint.bricks) {
      const baseColor = new THREE.Color(bd.colorHex);
      const mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: bd.kind === 'explosive' ? 1.08 : bd.kind === 'prism' ? 0.92 : 0.68,
        roughness: bd.kind === 'armored' ? 0.18 : 0.14,
        metalness: bd.kind === 'armored' ? 0.78 : 0.25,
        clearcoat: 1.0,
        clearcoatRoughness: 0.12,
        map: this.skinTarget === 'bricks' ? (this.customTexture ?? this.skinBundle?.map ?? null) : null,
        emissiveMap: this.skinTarget === 'bricks' && !this.customTexture ? this.skinBundle?.emissiveMap ?? null : null,
        bumpMap: this.customTexture ? null : this.skinBundle?.bumpMap ?? null,
        bumpScale: 0.05,
      });
      const mesh = new THREE.Mesh(this.brickGeo, mat);
      mesh.position.set(bd.x, ARENA_CONSTANTS.BRICK_HEIGHT * 0.52, bd.z);
      mesh.castShadow = !this.isSoftwareGl;
      mesh.receiveShadow = !this.isSoftwareGl;
      this.scene.add(mesh);
      this.bricks.push({ data: bd, mesh, mat, baseColor });
    }

    // Spawn Boss if boss stage
    if (blueprint.isBossStage && blueprint.bossKind && blueprint.bossName && blueprint.bossMaxHp) {
      const rig = buildBossGroup(blueprint.bossKind, this.isSoftwareGl);
      rig.group.position.set(0, 0, -7.8);
      this.scene.add(rig.group);
      this.boss = {
        kind: blueprint.bossKind,
        name: blueprint.bossName,
        hp: blueprint.bossMaxHp,
        maxHp: blueprint.bossMaxHp,
        x: 0,
        z: -7.8,
        vx: 3.1,
        phase: 1,
        attackPhase: 'idle',
        attackKind: 'barrage',
        attackTimer: 0,
        cooldownTimer: 2.2,
        hitFlashTimer: 0,
        rig,
      };
      this.bricksTotal += 1;
    }

    // Spawn mid-arena gravity bumpers (stages 2+ & boss stages)
    for (const bmp of blueprint.bumpers) {
      const rig = buildBumperGroup(bmp.radius);
      rig.group.position.set(bmp.x, 0, bmp.z);
      this.scene.add(rig.group);
      this.bumpers.push({ data: bmp, rig });
    }

    // Spawn starting ball
    this.spawnBall(0, attachBall ? ARENA_CONSTANTS.PADDLE_Z - 0.85 : 2.5, attachBall);
  }

  private spawnBall(x: number, z: number, attached: boolean, vx = 0, vz = -14): BallEntity {
    const rig = buildBallGroup(this.glowTex, this.shadowTex);
    rig.group.position.set(x, 0, z);
    rig.coreMat.emissive.set(this.currentSkinConfig.accentColor);
    (rig.haloSprite.material as THREE.SpriteMaterial).color.set(this.currentSkinConfig.primaryColor);
    this.scene.add(rig.group);
    const ball: BallEntity = { x, z, vx, vz, spin: 0, powerSmashTimer: 0, attached, attachOffsetX: 0, rig, trail: [] };
    this.balls.push(ball);
    return ball;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
    if (typing) return;

    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'Space', 'KeyA', 'KeyD'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyR' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.startNewGame(this.stage);
      return;
    }

    if (this.phase === 'playing') {
      if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD') {
        this.usePointerSteering = false;
      }
      this.heldKeys.add(code);
      if (code === 'Space' || code === 'Enter') {
        const hasAttached = this.balls.some((b) => b.attached);
        if (hasAttached) this.launchBalls();
        else this.fireLasers();
      } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
        this.triggerDash();
      }
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.phase !== 'playing') return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0) return;
    const nxRaw = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const nx = hasModifier(this.activeModifiers, 'mirror_controls') ? -nxRaw : nxRaw;
    const maxPlayX = ARENA_CONSTANTS.HALF_WIDTH - this.paddleWidth * 0.5 - 0.12;
    this.paddleTargetX = THREE.MathUtils.clamp(nx * (ARENA_CONSTANTS.HALF_WIDTH * 1.12), -maxPlayX, maxPlayX);
    this.usePointerSteering = true;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.phase !== 'playing') return;
    arcadeAudio.unlock();
    this.pointerDown = true;
    this.handlePointerMove(e);
    const hasAttached = this.balls.some((b) => b.attached);
    if (hasAttached) this.launchBalls();
    else if (this.laserTimer > 0) this.fireLasers();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;
    this.camera.aspect = aspect;

    // Pull camera back on narrow/portrait viewports so side rails fit vividly without dimming into fog
    if (aspect < 1.15) {
      const t = THREE.MathUtils.clamp((1.15 - aspect) / 0.72, 0, 1);
      const pullback = 1 + t * 0.44;
      this.baseFov = 46 + t * 14;
      this.camBasePos.set(0, 21.8 * pullback, 22.0 * pullback * 0.96);
      this.camBaseLook.set(0, 0.2, 0.4 + t * 1.4);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = 0.0175 * (1 - t * 0.45);
      }
    } else {
      this.baseFov = 46;
      this.camBasePos.set(0, 21.8, 22.0);
      this.camBaseLook.set(0, 0.2, -0.4);
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.density = 0.0175;
      }
    }
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w * 0.5, h * 0.5);
    }
  }

  private syncBodyState(): void {
    if (this.phase === 'stage_clear') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = this.phase;
    }
  }

  private addTrauma(amount: number): void {
    this.shakeTrauma = Math.min(1, this.shakeTrauma + amount);
  }

  private flashImpactLight(x: number, z: number, colorHex: number, intensity = 9): void {
    this.impactLight.position.set(x, 1.9, z);
    this.impactLight.color.setHex(colorHex);
    this.impactLight.intensity = intensity;
    this.impactLightTimer = 0.22;
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number | string, count: number, speed = 8.5): void {
    _tempColor.set(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_COUNT;
      const ang = Math.random() * Math.PI * 2;
      const elev = 0.2 + Math.random() * 0.9;
      const spd = speed * (0.45 + Math.random() * 0.85);
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.34 + Math.random() * 0.38;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = elev * spd * 0.72;
      slot.vz = Math.sin(ang) * spd;
      slot.scale = 0.65 + Math.random() * 0.9;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.color.copy(_tempColor);
    }
  }

  private emitStarburstWave(wave: PendingStarburstWave): void {
    const motionScale = this.reducedMotion ? 0.5 : 1;
    const count = this.reducedMotion ? Math.ceil(wave.rayCount * 0.55) : wave.rayCount;
    for (let i = 0; i < count; i++) {
      const slot = this.starburstRays[this.starburstCursor];
      this.starburstCursor = (this.starburstCursor + 1) % STARBURST_COUNT;

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const elev = (Math.random() - 0.35) * 0.9;
      const spd = wave.speed * (0.72 + Math.random() * 0.58) * motionScale;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.62 + wave.tier * 0.14 + Math.random() * 0.25;
      slot.x = wave.x;
      slot.y = wave.y;
      slot.z = wave.z;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = elev * spd * 0.58;
      slot.vz = Math.sin(angle) * spd * 0.68;
      slot.length = (2.1 + wave.tier * 0.85) * (0.75 + Math.random() * 0.55);
      slot.thickness = 0.2 + wave.tier * 0.08;
      slot.color.setHex(i % 3 === 0 ? wave.accentHex : wave.colorHex);
    }
    this.spawnShockwave(wave.x, wave.z, wave.colorHex, 3.2 + wave.tier * 1.85);
    this.flashImpactLight(wave.x, wave.z, wave.colorHex, 8 + wave.tier * 3);
  }

  /**
   * Schedules choreographed viewport-wide cascading neon starburst waves for 10x, 20x, and 30x streaks.
   * Waves sit cleanly around/above the upper perimeter so ball tracking stays 100% legible.
   */
  private triggerStarburstCascade(tier: 1 | 2 | 3, originX: number, originZ: number): void {
    this.starburstTier = Math.max(this.starburstTier, tier) as StarburstTier;
    this.starburstPulseTimer = 1.6 + tier * 0.4;
    arcadeAudio.playStarburst(tier, xToStereoPan(originX));

    if (!this.reducedMotion) {
      this.cameraFovBoost = Math.max(this.cameraFovBoost, 1.3 + tier * 0.9);
      this.addTrauma(0.14 + tier * 0.08);
    }
    this.chromaticSpike = Math.min(1, this.chromaticSpike + (this.reducedMotion ? 0.18 : 0.28 + tier * 0.18));

    if (tier === 1) {
      // 10x: Flare Cascade — centered cyan/gold star burst behind upper playfield
      this.starburstQueue.push({
        delay: 0,
        x: THREE.MathUtils.clamp(originX, -4.5, 4.5),
        y: 3.2,
        z: Math.min(-2.5, originZ),
        tier: 1,
        rayCount: 24,
        speed: 13.5,
        colorHex: 0x22d3ee,
        accentHex: 0xfde047,
      });
      this.emitCallout(originX, 2.0, originZ, `${this.combo}x FLARE CASCADE`, '#67e8f9', true);
    } else if (tier === 2) {
      // 20x: Prism Nova — sweeping left -> crest -> right triple rail volley
      const waves: PendingStarburstWave[] = [
        { delay: 0, x: -7.8, y: 3.6, z: -2.0, tier: 2, rayCount: 22, speed: 15.0, colorHex: 0x22d3ee, accentHex: 0xffffff },
        { delay: 0.14, x: 0, y: 4.8, z: -8.5, tier: 2, rayCount: 28, speed: 16.5, colorHex: 0xf59e0b, accentHex: 0x38bdf8 },
        { delay: 0.28, x: 7.8, y: 3.6, z: -2.0, tier: 2, rayCount: 22, speed: 15.0, colorHex: 0xfbbf24, accentHex: 0xffffff },
      ];
      this.starburstQueue.push(...waves);
      this.emitCallout(0, 2.4, -3.5, `${this.combo}x PRISM NOVA`, '#fcd34d', true);
    } else {
      // 30x+: Supernova Crown — 5-wave panoramic cascade framing the full viewport
      const waves: PendingStarburstWave[] = [
        { delay: 0, x: 0, y: 5.2, z: -10.5, tier: 3, rayCount: 34, speed: 18.5, colorHex: 0xfde047, accentHex: 0xffffff },
        { delay: 0.12, x: -8.4, y: 4.4, z: -6.2, tier: 3, rayCount: 26, speed: 16.8, colorHex: 0x22d3ee, accentHex: 0xfde68a },
        { delay: 0.12, x: 8.4, y: 4.4, z: -6.2, tier: 3, rayCount: 26, speed: 16.8, colorHex: 0xf59e0b, accentHex: 0x67e8f9 },
        { delay: 0.28, x: -7.2, y: 3.2, z: 3.0, tier: 3, rayCount: 24, speed: 15.5, colorHex: 0x38bdf8, accentHex: 0xffffff },
        { delay: 0.28, x: 7.2, y: 3.2, z: 3.0, tier: 3, rayCount: 24, speed: 15.5, colorHex: 0xfb923c, accentHex: 0xfef08a },
      ];
      this.starburstQueue.push(...waves);
      this.emitCallout(0, 2.6, -4.5, `${this.combo}x SUPERNOVA`, '#fef08a', true);
    }
  }

  private spawnPowerUp(x: number, z: number): void {
    const roll = this.mode === 'daily' && this.dailyRng ? this.dailyRng() : Math.random();
    const kind =
      this.mode === 'daily'
        ? rollDailyPowerUpKind(roll, hasModifier(this.activeModifiers, 'no_shield'))
        : rollPowerUpKind(roll);
    const group = buildPowerUpGroup(kind);
    group.position.set(x, 0, z);
    this.scene.add(group);
    this.powerUps.push({ kind, x, z, vz: 5.2, group });
  }

  private activatePowerUp(kind: PowerUpKind): void {
    arcadeAudio.playPowerUp();
    this.spawnBurst(this.paddleX, 0.7, ARENA_CONSTANTS.PADDLE_Z, POWERUP_META[kind].color, 18, 7.5);
    this.emitCallout(this.paddleX, 1.3, ARENA_CONSTANTS.PADDLE_Z - 0.6, POWERUP_META[kind].label.toUpperCase(), POWERUP_META[kind].color, true);
    this.addTrauma(0.12);
    this.chromaticSpike = Math.min(1, this.chromaticSpike + 0.18);
    this.powerUpsThisRun += 1;
    this.updateCareerStats((s) => {
      s.powerUpsCollected += 1;
      s.maxPowerUpsInRun = Math.max(s.maxPowerUpsInRun, this.powerUpsThisRun);
    });
    this.recordMissionEvent({ metric: 'powerups', delta: 1 });

    if (kind === 'multi') {
      const existing = [...this.balls];
      const maxBalls = 9;
      for (const b of existing) {
        if (this.balls.length >= maxBalls) break;
        const spd = getStageBallSpeed(this.stage) * (this.slowTimer > 0 ? 0.72 : 1);
        const baseAng = Math.atan2(b.vx, -b.vz);
        for (const deltaAng of [-0.38, 0.38]) {
          if (this.balls.length >= maxBalls) break;
          const nv = enforceBallVelocity(Math.sin(baseAng + deltaAng) * spd, -Math.cos(baseAng + deltaAng) * spd, spd);
          this.spawnBall(b.x, b.z, false, nv.x, nv.z);
        }
      }
    } else if (kind === 'laser') {
      this.laserTimer = ARENA_CONSTANTS.POWERUP_DURATION.laser;
      this.laserCharges = 36;
    } else if (kind === 'wide') {
      this.wideTimer = ARENA_CONSTANTS.POWERUP_DURATION.wide;
    } else if (kind === 'shield') {
      this.shieldActive = true;
      this.arenaRig.shieldBarrier.visible = true;
    } else if (kind === 'nova') {
      this.novaTimer = ARENA_CONSTANTS.POWERUP_DURATION.nova;
    } else if (kind === 'slow') {
      this.slowTimer = ARENA_CONSTANTS.POWERUP_DURATION.slow;
    }
    this.emitHud();
  }

  private damageBrick(
    brick: BrickEntity,
    amount: number,
    allowChain = true,
    source: 'ball' | 'laser' | 'smash' | 'explosion' = 'ball',
  ): void {
    if (!brick.data.alive) return;
    brick.data.hp -= amount;
    brick.data.flashTimer = 0.08;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = ARENA_CONSTANTS.COMBO_WINDOW;

    if (this.combo >= 30 && Math.floor(this.combo / 10) > Math.floor(this.lastMilestoneCombo / 10)) {
      this.lastMilestoneCombo = this.combo;
      this.triggerStarburstCascade(3, brick.data.x, brick.data.z);
    } else if (this.combo >= 20 && this.lastMilestoneCombo < 20) {
      this.lastMilestoneCombo = 20;
      this.triggerStarburstCascade(2, brick.data.x, brick.data.z);
    } else if (this.combo >= 10 && this.lastMilestoneCombo < 10) {
      this.lastMilestoneCombo = 10;
      this.triggerStarburstCascade(1, brick.data.x, brick.data.z);
    }

    if (brick.data.hp <= 0) {
      brick.data.alive = false;
      this.scene.remove(brick.mesh);
      const glassBonus = hasModifier(this.activeModifiers, 'glass_cannon') ? 2 : 1;
      const dailyMult = this.mode === 'daily' && this.dailyConfig ? this.dailyConfig.scoreMultiplier : 1;
      const pts = Math.round(computeBrickScore(brick.data.points * glassBonus, this.combo, this.stage) * dailyMult);
      this.score += pts;
      if (this.mode === 'daily') {
        if (this.score > this.dailyBestScore) this.dailyBestScore = this.score;
      } else if (this.score > this.bestScore) {
        this.bestScore = this.score;
      }

      const isExplosive = brick.data.kind === 'explosive';
      this.updateCareerStats((s) => {
        s.totalBricksBroken += 1;
        s.bestCombo = Math.max(s.bestCombo, this.combo);
        s.bestRunScore = Math.max(s.bestRunScore, Math.round(this.score));
        if (source === 'laser') s.laserKills += 1;
        if (source === 'smash') s.powerSmashes += 1;
        if (isExplosive) s.explosionsTriggered += 1;
      });
      this.recordMissionEvent({ metric: 'bricks_broken', delta: 1 });
      this.recordMissionEvent({ metric: 'peak_combo', value: this.combo });
      this.recordMissionEvent({ metric: 'run_score', value: this.score });
      if (source === 'laser') this.recordMissionEvent({ metric: 'laser_kills', delta: 1 });
      if (source === 'smash') this.recordMissionEvent({ metric: 'power_smashes', delta: 1 });
      if (isExplosive) this.recordMissionEvent({ metric: 'explosions', delta: 1 });

      this.spawnBurst(brick.data.x, 0.45, brick.data.z, brick.data.colorHex, isExplosive ? 28 : 14, isExplosive ? 11.5 : 7.8);
      this.flashImpactLight(brick.data.x, brick.data.z, isExplosive ? 0xfb923c : brick.baseColor.getHex(), isExplosive ? 12 : 6);
      this.emitCallout(
        brick.data.x,
        1.1,
        brick.data.z,
        source === 'smash' ? `SMASH +${pts}` : `+${pts}`,
        isExplosive ? '#fb923c' : source === 'smash' ? '#fde047' : '#e2e8f0',
        isExplosive || source === 'smash',
      );

      const pan = xToStereoPan(brick.data.x);
      if (isExplosive) {
        arcadeAudio.playExplosion(false, pan);
        this.spawnShockwave(brick.data.x, brick.data.z, 0xfb923c, 4.4);
        this.addTrauma(0.36);
        this.chromaticSpike = Math.min(1, this.chromaticSpike + 0.55);
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
        this.cameraFovBoost = Math.max(this.cameraFovBoost, 2.2);
        if (allowChain) {
          for (const other of this.bricks) {
            if (!other.data.alive || other === brick) continue;
            const d = Math.hypot(other.data.x - brick.data.x, other.data.z - brick.data.z);
            if (d < 2.8) {
              this.damageBrick(other, 2, false, 'explosion');
            }
          }
        }
      } else {
        arcadeAudio.playBrickHit(this.combo, true, pan);
        this.spawnShockwave(brick.data.x, brick.data.z, brick.data.colorHex, 1.85);
        this.addTrauma(0.11);

        // Volatile Chains Daily modifier: micro-blast damages adjacent bricks
        if (allowChain && hasModifier(this.activeModifiers, 'volatile_chains')) {
          arcadeAudio.playVolatileChain(pan);
          this.spawnShockwave(brick.data.x, brick.data.z, 0xfb923c, 2.75);
          for (const other of this.bricks) {
            if (!other.data.alive || other === brick) continue;
            const d = Math.hypot(other.data.x - brick.data.x, other.data.z - brick.data.z);
            if (d < 1.95) {
              this.damageBrick(other, 1, false, 'explosion');
            }
          }
        }
      }

      // Generous power-up drop rate
      if (isExplosive || Math.random() < (brick.data.kind === 'prism' ? 0.55 : 0.2)) {
        this.spawnPowerUp(brick.data.x, brick.data.z);
      }
    } else {
      arcadeAudio.playBrickHit(this.combo, false, xToStereoPan(brick.data.x));
      this.spawnBurst(brick.data.x, 0.42, brick.data.z, 0xffffff, 6, 5.2);
      this.addTrauma(0.06);
      // Darken armored hue slightly when cracked
      brick.mat.color.copy(brick.baseColor).lerp(new THREE.Color(0x94a3b8), 0.35);
    }
  }

  private damageBoss(amount: number, hitX: number, hitZ: number): void {
    if (!this.boss) return;
    this.boss.hp = Math.max(0, this.boss.hp - amount);
    this.boss.hitFlashTimer = 0.09;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = ARENA_CONSTANTS.COMBO_WINDOW;
    const glassBonus = hasModifier(this.activeModifiers, 'glass_cannon') ? 2 : 1;
    const dailyMult = this.mode === 'daily' && this.dailyConfig ? this.dailyConfig.scoreMultiplier : 1;
    this.score += Math.round(computeBrickScore(320 * glassBonus, this.combo, this.stage) * dailyMult);
    if (this.mode === 'daily') {
      if (this.score > this.dailyBestScore) this.dailyBestScore = this.score;
    } else if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }

    const pan = xToStereoPan(hitX);
    const newPhase = this.boss.hp <= this.boss.maxHp * 0.4 ? 3 : this.boss.hp <= this.boss.maxHp * 0.7 ? 2 : 1;
    if (newPhase > this.boss.phase) {
      this.boss.phase = newPhase;
      this.hitstopTimer = 0.065;
      this.addTrauma(0.5);
      this.cameraFovBoost = 3.2;
      arcadeAudio.playExplosion(true, pan);
      this.spawnShockwave(this.boss.x, this.boss.z, 0xfbbf24, 6.2);
      this.spawnBurst(this.boss.x, 1.1, this.boss.z, 0xfbbf24, 34, 12.5);
    } else {
      arcadeAudio.playBrickHit(this.combo, true, pan);
      this.spawnShockwave(hitX, hitZ, 0xf43f5e, 2.2);
      this.addTrauma(0.16);
      this.spawnBurst(hitX, 0.9, hitZ, this.boss.kind === 'aegis' ? 0xf43f5e : 0xa855f7, 14, 8.5);
    }
    this.flashImpactLight(hitX, hitZ, 0xf43f5e, 10);

    if (this.boss.hp <= 0) {
      this.spawnBurst(this.boss.x, 1.2, this.boss.z, 0xfbbf24, 48, 15);
      this.spawnBurst(this.boss.x, 1.2, this.boss.z, 0x22d3ee, 32, 13);
      this.spawnShockwave(this.boss.x, this.boss.z, 0xfbbf24, 8.5);
      this.emitCallout(this.boss.x, 1.8, this.boss.z, 'BOSS SLAIN!', '#fde047', true);
      arcadeAudio.playExplosion(true, pan);
      this.hitstopTimer = 0.08;
      this.addTrauma(0.75);
      this.chromaticSpike = 1.0;
      this.cameraFovBoost = 4.5;
      this.score += 2500 + this.stage * 500;
      if (this.score > this.bestScore) this.bestScore = this.score;
      this.updateCareerStats((s) => {
        s.bossesDefeated += 1;
        s.bestRunScore = Math.max(s.bestRunScore, Math.round(this.score));
      });
      this.recordMissionEvent({ metric: 'bosses_defeated', delta: 1 });
      this.awardPassiveShards(60, this.boss.x, this.boss.z);
      this.scene.remove(this.boss.rig.group);
      this.boss = null;
      this.checkStageClear();
    }
  }

  private loseLife(): void {
    this.lives -= 1;
    this.livesLostThisStage += 1;
    this.combo = 0;
    this.lastMilestoneCombo = 0;
    this.starburstTier = 0;
    this.comboTimer = 0;
    this.chromaticSpike = Math.min(1, this.chromaticSpike + 0.65);
    arcadeAudio.playLifeLost();
    this.addTrauma(0.45);
    this.flashImpactLight(this.paddleX, ARENA_CONSTANTS.PADDLE_Z, 0xf43f5e, 10);

    if (this.lives <= 0) {
      this.lives = 0;
      this.finishRun(false);
    } else {
      this.spawnBall(this.paddleX, ARENA_CONSTANTS.PADDLE_Z - 0.85, true);
    }
    this.emitHud();
  }

  private checkStageClear(): void {
    const remainingBricks = this.bricks.filter((b) => b.data.alive).length;
    if (remainingBricks === 0 && !this.boss) {
      arcadeAudio.playStageClear();
      const bonusBase = 1000 + this.stage * 250;
      const dailyMult = this.mode === 'daily' && this.dailyConfig ? this.dailyConfig.scoreMultiplier : 1;
      this.score += Math.round(bonusBase * dailyMult);
      if (this.mode === 'daily') {
        if (this.score > this.dailyBestScore) this.dailyBestScore = this.score;
        this.recordDailyBestSnapshot();
      } else if (this.score > this.bestScore) {
        this.bestScore = this.score;
      }
      this.updateCareerStats((s) => {
        s.stagesCleared += 1;
        s.highestStage = Math.max(s.highestStage, this.stage + 1);
        s.bestRunScore = Math.max(s.bestRunScore, Math.round(this.score));
        if (this.livesLostThisStage === 0) s.flawlessClears += 1;
      });
      this.recordMissionEvent({ metric: 'stages_cleared', delta: 1 });
      this.recordMissionEvent({ metric: 'run_score', value: this.score });
      this.awardPassiveShards(15, 0, -2);
      this.phase = 'stage_clear';
      this.lastRunWasVictory = true;
      this.syncBodyState();
      this.emitHud();
    }
  }

  private recordDailyBestSnapshot(): boolean {
    if (this.mode !== 'daily' || !this.dailyConfig) return false;
    const callsign = loadCallsign();
    const res = upsertDailyBestEntry(this.dailyEntries, {
      name: callsign,
      score: this.score,
      stage: this.stage,
      maxCombo: this.maxCombo,
      dayKey: this.dailyConfig.dayKey,
      modifiers: this.dailyConfig.modifiers.map((m) => m.id),
      isPlayer: true,
      source: 'local',
    });
    if (res.updated) {
      this.dailyEntries = res.entries;
      const map = loadDailyBoardMap();
      map[this.dailyConfig.dayKey] = res.entries;
      saveDailyBoardMap(map);
      this.callbacks.onDailyBoardUpdate?.(this.dailyConfig.dayKey, res.entries);
    }
    this.dailyBestScore = Math.max(this.dailyBestScore, Math.round(this.score));
    return res.isNewBest;
  }

  private finishRun(isVictory: boolean): void {
    this.phase = 'gameover';
    this.lastRunWasVictory = isVictory;
    if (!this.runRecorded) {
      this.runRecorded = true;
      this.updateCareerStats((s) => {
        s.totalScore += Math.round(this.score);
        s.bestRunScore = Math.max(s.bestRunScore, Math.round(this.score));
        s.bestCombo = Math.max(s.bestCombo, this.maxCombo);
        s.highestStage = Math.max(s.highestStage, this.stage);
      });

      if (this.mode === 'daily' && this.dailyConfig) {
        this.lastRunIsNewRecord = this.recordDailyBestSnapshot();
      } else {
        const callsign = loadCallsign();
        const result = insertLeaderboardEntry(this.leaderboard, {
          name: callsign,
          score: this.score,
          stage: this.stage,
          maxCombo: this.maxCombo,
          mode: 'arcade',
        });
        this.leaderboard = result.entries;
        this.lastRunIsNewRecord = result.isNewBest;
        this.bestScore = Math.max(this.bestScore, this.score);
        saveLeaderboard(this.leaderboard);
        this.callbacks.onLeaderboardUpdate(this.leaderboard);
      }
    }
    this.syncBodyState();
    this.emitHud();
  }

  private updateSimulation(simDt: number): void {
    this.stageSpawnElapsed += simDt;

    // Power-up timers
    if (this.laserTimer > 0) this.laserTimer = Math.max(0, this.laserTimer - simDt);
    if (this.laserFireCooldown > 0) this.laserFireCooldown = Math.max(0, this.laserFireCooldown - simDt);
    if (this.wideTimer > 0) this.wideTimer = Math.max(0, this.wideTimer - simDt);
    if (this.novaTimer > 0) this.novaTimer = Math.max(0, this.novaTimer - simDt);
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - simDt);

    // Smooth combo timer decay
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - simDt);
      if (this.comboTimer === 0) {
        this.combo = 0;
        this.lastMilestoneCombo = 0;
        this.starburstTier = 0;
      }
    }

    // Smooth paddle width transition (honors Shrinking Paddle daily modifier)
    const baseWidth = this.getBasePaddleWidth();
    const targetWidth = this.wideTimer > 0 ? Math.max(ARENA_CONSTANTS.PADDLE_WIDE_WIDTH * (baseWidth / ARENA_CONSTANTS.PADDLE_BASE_WIDTH), baseWidth + 1.4) : baseWidth;
    this.paddleWidth = THREE.MathUtils.damp(this.paddleWidth, targetWidth, 9, simDt);

    // Dash cooldown & timer
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - simDt);
    if (this.dashTimer > 0) this.dashTimer = Math.max(0, this.dashTimer - simDt);

    // Paddle movement (keyboard, virtual thumbstick, dash boost, or pointer; honors Mirror Controls)
    const prevX = this.paddleX;
    const maxPlayX = ARENA_CONSTANTS.HALF_WIDTH - this.paddleWidth * 0.5 - 0.12;
    const mirror = hasModifier(this.activeModifiers, 'mirror_controls');
    const rawKeyLeft = this.heldKeys.has('ArrowLeft') || this.heldKeys.has('KeyA');
    const rawKeyRight = this.heldKeys.has('ArrowRight') || this.heldKeys.has('KeyD');
    const keyLeft = mirror ? rawKeyRight : rawKeyLeft;
    const keyRight = mirror ? rawKeyLeft : rawKeyRight;
    const keySpeed = 19.5;

    if (this.dashTimer > 0) {
      const dashDir = mirror ? -this.dashDirection : this.dashDirection;
      this.paddleX = THREE.MathUtils.clamp(this.paddleX + dashDir * 38.0 * simDt, -maxPlayX, maxPlayX);
      this.paddleTargetX = this.paddleX;
    } else if (Math.abs(this.virtualAxisX) > 0.04) {
      this.paddleX = THREE.MathUtils.clamp(this.paddleX + this.virtualAxisX * keySpeed * 1.15 * simDt, -maxPlayX, maxPlayX);
      this.paddleTargetX = this.paddleX;
    } else if (keyLeft && !keyRight) {
      this.paddleTargetX = Math.max(-maxPlayX, this.paddleX - keySpeed * simDt);
      this.paddleX = THREE.MathUtils.clamp(this.paddleX - keySpeed * simDt, -maxPlayX, maxPlayX);
    } else if (keyRight && !keyLeft) {
      this.paddleTargetX = Math.min(maxPlayX, this.paddleX + keySpeed * simDt);
      this.paddleX = THREE.MathUtils.clamp(this.paddleX + keySpeed * simDt, -maxPlayX, maxPlayX);
    } else if (this.usePointerSteering) {
      this.paddleX = THREE.MathUtils.damp(this.paddleX, THREE.MathUtils.clamp(this.paddleTargetX, -maxPlayX, maxPlayX), 24, simDt);
    }
    this.paddleVelX = (this.paddleX - prevX) / Math.max(0.001, simDt);

    // Hold Space or pointer with lasers active -> auto burst
    if ((this.heldKeys.has('Space') || this.pointerDown) && this.laserTimer > 0 && !this.balls.some((b) => b.attached)) {
      this.fireLasers();
    }

    // Update paddle visual transform & wing/cannon animations
    this.paddleSquashX = THREE.MathUtils.damp(this.paddleSquashX, 1, 14, simDt);
    this.paddleSquashZ = THREE.MathUtils.damp(this.paddleSquashZ, 1, 14, simDt);
    const wideRatio = (this.paddleWidth - ARENA_CONSTANTS.PADDLE_BASE_WIDTH) / (ARENA_CONSTANTS.PADDLE_WIDE_WIDTH - ARENA_CONSTANTS.PADDLE_BASE_WIDTH);
    this.paddleRig.group.position.set(this.paddleX, 0, ARENA_CONSTANTS.PADDLE_Z);
    this.paddleRig.group.scale.set(
      (this.paddleWidth / ARENA_CONSTANTS.PADDLE_BASE_WIDTH) * this.paddleSquashX,
      1,
      this.paddleSquashZ,
    );
    this.paddleRig.group.rotation.z = THREE.MathUtils.clamp(-this.paddleVelX * 0.014, -0.22, 0.22);
    this.paddleRig.leftWing.position.x = -1.18 - wideRatio * 0.22;
    this.paddleRig.rightWing.position.x = 1.18 + wideRatio * 0.22;

    const cannonActive = this.laserTimer > 0;
    this.paddleRig.leftCannon.visible = cannonActive;
    this.paddleRig.rightCannon.visible = cannonActive;
    const cs = cannonActive ? 1 : 0.01;
    this.paddleRig.leftCannon.scale.set(cs, cs, cs);
    this.paddleRig.rightCannon.scale.set(cs, cs, cs);

    // Shield visual
    this.arenaRig.shieldBarrier.visible = this.shieldActive;
    this.arenaRig.shieldBarrierMat.opacity = this.shieldActive
      ? 0.42 + Math.sin(this.elapsedTime * 7) * 0.14
      : 0;

    // Update Balls
    const speedMult = this.slowTimer > 0 ? 0.7 : 1;
    const targetSpeed = this.getActiveBallSpeed() * speedMult;
    const isNova = this.novaTimer > 0;
    const hyperGravity = hasModifier(this.activeModifiers, 'hyper_gravity');
    const deadBalls: number[] = [];

    for (let bi = 0; bi < this.balls.length; bi++) {
      const ball = this.balls[bi];
      if (ball.attached) {
        ball.x = THREE.MathUtils.clamp(this.paddleX + ball.attachOffsetX, -maxPlayX, maxPlayX);
        ball.z = ARENA_CONSTANTS.PADDLE_Z - 0.85;
      } else {
        // Sub-step physics to avoid tunneling at high speeds
        const subSteps = 2;
        const subDt = simDt / subSteps;
        for (let s = 0; s < subSteps; s++) {
          ball.x += ball.vx * subDt;
          ball.z += ball.vz * subDt;

          // Side walls
          if (ball.x - ARENA_CONSTANTS.BALL_RADIUS < -ARENA_CONSTANTS.HALF_WIDTH) {
            ball.x = -ARENA_CONSTANTS.HALF_WIDTH + ARENA_CONSTANTS.BALL_RADIUS;
            ball.vx = Math.abs(ball.vx);
            ball.spin *= 0.7;
            arcadeAudio.playWallHit(xToStereoPan(ball.x));
            this.spawnBurst(ball.x, 0.4, ball.z, this.currentSkinConfig.primaryColor, 5, 4.5);
          } else if (ball.x + ARENA_CONSTANTS.BALL_RADIUS > ARENA_CONSTANTS.HALF_WIDTH) {
            ball.x = ARENA_CONSTANTS.HALF_WIDTH - ARENA_CONSTANTS.BALL_RADIUS;
            ball.vx = -Math.abs(ball.vx);
            ball.spin *= 0.7;
            arcadeAudio.playWallHit(xToStereoPan(ball.x));
            this.spawnBurst(ball.x, 0.4, ball.z, this.currentSkinConfig.primaryColor, 5, 4.5);
          }

          // Back wall
          if (ball.z - ARENA_CONSTANTS.BALL_RADIUS < ARENA_CONSTANTS.TOP_Z) {
            ball.z = ARENA_CONSTANTS.TOP_Z + ARENA_CONSTANTS.BALL_RADIUS;
            ball.vz = Math.abs(ball.vz);
            ball.spin *= 0.7;
            arcadeAudio.playWallHit(xToStereoPan(ball.x));
            this.spawnBurst(ball.x, 0.4, ball.z, this.currentSkinConfig.primaryColor, 5, 4.5);
          }

          // Safety Floor Shield
          if (this.shieldActive && ball.vz > 0 && ball.z + ARENA_CONSTANTS.BALL_RADIUS >= ARENA_CONSTANTS.BOTTOM_Z - 0.25) {
            ball.z = ARENA_CONSTANTS.BOTTOM_Z - 0.25 - ARENA_CONSTANTS.BALL_RADIUS;
            ball.vz = -Math.abs(ball.vz);
            this.shieldActive = false;
            arcadeAudio.playShieldSave(xToStereoPan(ball.x));
            this.spawnShockwave(ball.x, ARENA_CONSTANTS.BOTTOM_Z - 0.25, 0xa78bfa, 3.0);
            this.addTrauma(0.24);
            this.spawnBurst(ball.x, 0.35, ARENA_CONSTANTS.BOTTOM_Z - 0.25, 0xa78bfa, 22, 8.5);
          }

          // Paddle collision + Magnus spin & Dash Power Smash!
          if (ball.vz > 0) {
            const pHit = circleIntersectsAabb(
              ball.x,
              ball.z,
              ARENA_CONSTANTS.BALL_RADIUS,
              this.paddleX,
              ARENA_CONSTANTS.PADDLE_Z,
              this.paddleWidth + 0.14,
              ARENA_CONSTANTS.PADDLE_DEPTH + 0.1,
            );
            if (pHit.hit) {
              const isPowerSmash = this.dashTimer > 0 || Math.abs(this.paddleVelX) > 22;
              const hitSpeed = isPowerSmash ? targetSpeed * 1.18 : targetSpeed;
              ball.z = ARENA_CONSTANTS.PADDLE_Z - ARENA_CONSTANTS.PADDLE_DEPTH * 0.5 - ARENA_CONSTANTS.BALL_RADIUS - 0.04;
              const bounce = computePaddleBounce(ball.x, this.paddleX, this.paddleWidth, this.paddleVelX, hitSpeed);
              ball.vx = bounce.x;
              ball.vz = bounce.z;
              ball.spin = THREE.MathUtils.clamp(this.paddleVelX * 0.18, -5.0, 5.0);
              if (isPowerSmash) {
                ball.powerSmashTimer = 2.4;
                this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
                this.spawnShockwave(ball.x, ball.z, 0xfbbf24, 3.2);
              }
              this.paddleSquashX = 1.1;
              this.paddleSquashZ = 0.72;
              this.addTrauma(isPowerSmash ? 0.2 : 0.08);
              arcadeAudio.playPaddleHit(1 + Math.min(0.4, Math.abs(this.paddleVelX) * 0.02), xToStereoPan(ball.x), isPowerSmash);
              this.spawnBurst(ball.x, 0.4, ball.z, isPowerSmash ? 0xfbbf24 : this.currentSkinConfig.accentColor, isPowerSmash ? 18 : 8, isPowerSmash ? 8.5 : 5.2);
            }
          }

          // Mid-arena Gravity Bumper collisions
          for (const bmp of this.bumpers) {
            const cHit = circleIntersectsCircle(
              ball.x,
              ball.z,
              ARENA_CONSTANTS.BALL_RADIUS,
              bmp.data.x,
              bmp.data.z,
              bmp.data.radius,
            );
            if (cHit.hit) {
              ball.x += cHit.nx * cHit.penetration;
              ball.z += cHit.nz * cHit.penetration;
              const refl = reflectVelocity(ball.vx, ball.vz, cHit.nx, cHit.nz);
              const fixed = enforceBallVelocity(refl.x, refl.z, targetSpeed * 1.12);
              ball.vx = fixed.x;
              ball.vz = fixed.z;
              bmp.data.hitFlash = 0.2;
              this.score += 75;
              if (this.score > this.bestScore) this.bestScore = this.score;
              this.updateCareerStats((s) => {
                s.bumperHits += 1;
              });
              this.recordMissionEvent({ metric: 'bumper_hits', delta: 1 });
              arcadeAudio.playBumperHit(xToStereoPan(bmp.data.x));
              this.spawnShockwave(bmp.data.x, bmp.data.z, 0x22d3ee, 2.8);
              this.spawnBurst(ball.x, 0.45, ball.z, 0x22d3ee, 10, 6.2);
              this.emitCallout(bmp.data.x, 1.0, bmp.data.z, '+75', '#22d3ee');
              this.addTrauma(0.1);
            }
          }

          // Brick collisions
          for (const brick of this.bricks) {
            if (!brick.data.alive) continue;
            const hit = circleIntersectsAabb(
              ball.x,
              ball.z,
              ARENA_CONSTANTS.BALL_RADIUS,
              brick.data.x,
              brick.data.z,
              brick.data.width,
              brick.data.depth,
            );
            if (hit.hit) {
              if (!isNova) {
                ball.x += hit.nx * hit.penetration;
                ball.z += hit.nz * hit.penetration;
                const refl = reflectVelocity(ball.vx, ball.vz, hit.nx, hit.nz);
                const fixed = enforceBallVelocity(refl.x, refl.z, targetSpeed);
                ball.vx = fixed.x;
                ball.vz = fixed.z;
              }
              const isSmash = ball.powerSmashTimer > 0;
              const dmg = isNova ? 3 : isSmash ? 2 : 1;
              this.damageBrick(brick, dmg, true, isSmash ? 'smash' : 'ball');
              if (!isNova) break;
            }
          }

          // Boss collision
          if (this.boss) {
            const bHit = circleIntersectsAabb(
              ball.x,
              ball.z,
              ARENA_CONSTANTS.BALL_RADIUS + 0.12,
              this.boss.x,
              this.boss.z,
              3.9,
              2.6,
            );
            if (bHit.hit) {
              ball.x += bHit.nx * bHit.penetration;
              ball.z += bHit.nz * bHit.penetration;
              const refl = reflectVelocity(ball.vx, ball.vz, bHit.nx, bHit.nz);
              const fixed = enforceBallVelocity(refl.x, refl.z, targetSpeed);
              ball.vx = fixed.x;
              ball.vz = fixed.z;
              this.damageBoss(isNova || ball.powerSmashTimer > 0 ? 2 : 1, ball.x, ball.z);
            }
          }
        }

        // Magnus spin lateral curve + Hyper-Gravity pull (Daily modifier)
        if (ball.powerSmashTimer > 0) ball.powerSmashTimer = Math.max(0, ball.powerSmashTimer - simDt);
        const effSpeed = ball.powerSmashTimer > 0 ? targetSpeed * 1.16 : targetSpeed;
        const spinFactor = hyperGravity ? ball.spin * 1.45 : ball.spin;
        const gravPullZ = hyperGravity ? 5.8 * simDt : 0;
        const curved = applyMagnusCurve(ball.vx, ball.vz + gravPullZ, spinFactor, simDt, effSpeed);
        ball.vx = curved.x;
        ball.vz = curved.z;
        ball.spin = THREE.MathUtils.damp(ball.spin, 0, hyperGravity ? 0.95 : 1.35, simDt);

        // Fell out of arena
        if (ball.z > ARENA_CONSTANTS.BOTTOM_Z + 1.4) {
          deadBalls.push(bi);
        }
      }

      // Record trail using customizable preset length
      const maxTrailLen = TRAIL_LENGTH_COUNT[this.trailSettings.length];
      ball.trail.unshift({ x: ball.x, z: ball.z });
      while (ball.trail.length > maxTrailLen) ball.trail.pop();

      // Update ball rig & velocity stretch/spin feedback
      const smashed = isNova || ball.powerSmashTimer > 0;
      const trailPreset = getTrailPreset(this.trailSettings.activePresetId);
      ball.rig.group.position.set(ball.x, 0, ball.z);
      ball.rig.ringMesh.rotation.y += simDt * (5.2 + Math.abs(ball.spin) * 2.8);
      ball.rig.ringMesh.rotation.z += simDt * 3.1;
      ball.rig.coreMat.emissive.set(smashed ? '#fbbf24' : trailPreset.headColor);
      (ball.rig.haloSprite.material as THREE.SpriteMaterial).color.set(
        smashed ? '#fbbf24' : trailPreset.sparkColor,
      );
    }

    // Update Bumper flashes & Shockwave rings
    for (const bmp of this.bumpers) {
      if (bmp.data.hitFlash > 0) {
        bmp.data.hitFlash = Math.max(0, bmp.data.hitFlash - simDt);
        const s = 1 + bmp.data.hitFlash * 1.35;
        bmp.rig.group.scale.set(s, 1, s);
        bmp.rig.coreMat.emissive.setHex(0xfbbf24);
        bmp.rig.ringMat.emissive.setHex(0xfbbf24);
      } else {
        bmp.rig.group.scale.set(1, 1, 1);
        bmp.rig.coreMat.emissive.set(this.currentSkinConfig.primaryColor);
        bmp.rig.ringMat.emissive.set(this.currentSkinConfig.primaryColor);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life += simDt;
      if (sw.life >= sw.maxLife) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = sw.life / sw.maxLife;
      const s = 1 + p * sw.maxScale;
      sw.mesh.scale.set(s, s, 1);
      sw.mat.opacity = (1 - p) * 0.85;
    }

    // Remove lost balls
    for (let i = deadBalls.length - 1; i >= 0; i--) {
      const idx = deadBalls[i];
      this.scene.remove(this.balls[idx].rig.group);
      this.balls.splice(idx, 1);
    }
    if (this.balls.length === 0 && this.phase === 'playing') {
      this.loseLife();
    }

    // Update dynamic ball point light & Spotlight Arena tracking beams
    if (this.balls.length > 0) {
      const lead = this.balls[0];
      this.ballLight.position.set(lead.x, 1.45, lead.z);
      this.ballLight.color.set(isNova ? '#fbbf24' : this.currentSkinConfig.primaryColor);
      if (this.ballSpotLight.intensity > 0) {
        this.ballSpotLight.position.set(lead.x * 0.55, 13, lead.z * 0.45);
        this.ballSpotLight.target.position.set(lead.x, 0.25, lead.z);
        this.ballSpotLight.target.updateMatrixWorld();
      }
    }
    if (this.paddleSpotLight.intensity > 0) {
      this.paddleSpotLight.position.set(this.paddleX * 0.65, 11.2, ARENA_CONSTANTS.PADDLE_Z + 1.8);
      this.paddleSpotLight.target.position.set(this.paddleX, 0.25, ARENA_CONSTANTS.PADDLE_Z - 0.5);
      this.paddleSpotLight.target.updateMatrixWorld();
    }

    // Update Lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.z += l.vz * simDt;
      l.mesh.position.z = l.z;
      let hit = false;

      for (const brick of this.bricks) {
        if (!brick.data.alive) continue;
        if (
          Math.abs(l.x - brick.data.x) < brick.data.width * 0.55 &&
          Math.abs(l.z - brick.data.z) < brick.data.depth * 0.6 + 0.3
        ) {
          this.damageBrick(brick, 1, true, 'laser');
          hit = true;
          break;
        }
      }

      if (!hit && this.boss) {
        if (Math.abs(l.x - this.boss.x) < 2.2 && Math.abs(l.z - this.boss.z) < 1.5) {
          this.damageBoss(1, l.x, l.z);
          hit = true;
        }
      }

      if (hit || l.z < ARENA_CONSTANTS.TOP_Z - 0.5) {
        this.scene.remove(l.mesh);
        this.lasers.splice(i, 1);
      }
    }

    // Update Power-Up capsules
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const p = this.powerUps[i];
      p.z += p.vz * simDt;
      p.group.position.set(p.x, 0, p.z);
      p.group.rotation.y += simDt * 2.8;
      p.group.children[0].position.y = 0.45 + Math.sin(this.elapsedTime * 5 + i) * 0.08;

      if (
        Math.abs(p.x - this.paddleX) < this.paddleWidth * 0.56 &&
        Math.abs(p.z - ARENA_CONSTANTS.PADDLE_Z) < 0.78
      ) {
        this.activatePowerUp(p.kind);
        this.scene.remove(p.group);
        this.powerUps.splice(i, 1);
        continue;
      }

      if (p.z > ARENA_CONSTANTS.BOTTOM_Z + 1.2) {
        this.scene.remove(p.group);
        this.powerUps.splice(i, 1);
      }
    }

    // Update Boss AI & Attacks
    this.updateBoss(simDt);

    // Update Enemy Projectiles
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.x += ep.vx * simDt * speedMult;
      ep.z += ep.vz * simDt * speedMult;
      ep.mesh.position.set(ep.x, 0.55, ep.z);

      // Bounce off side walls
      if (ep.x < -ARENA_CONSTANTS.HALF_WIDTH + 0.4 || ep.x > ARENA_CONSTANTS.HALF_WIDTH - 0.4) {
        ep.vx = -ep.vx;
      }

      // Hit paddle!
      if (
        Math.abs(ep.x - this.paddleX) < this.paddleWidth * 0.5 &&
        Math.abs(ep.z - ARENA_CONSTANTS.PADDLE_Z) < 0.6
      ) {
        this.scene.remove(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
        if (this.shieldActive) {
          this.shieldActive = false;
          arcadeAudio.playShieldSave();
          this.spawnBurst(ep.x, 0.6, ep.z, 0xa78bfa, 16, 7);
        } else {
          this.addTrauma(0.45);
          this.hitstopTimer = 0.04;
          arcadeAudio.playExplosion(false);
          this.spawnBurst(ep.x, 0.6, ep.z, 0xf43f5e, 18, 8);
          this.loseLife();
        }
        continue;
      }

      if (ep.z > ARENA_CONSTANTS.BOTTOM_Z + 1.4) {
        this.scene.remove(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }

    // Brick spawn pop-in & hit flash
    for (const b of this.bricks) {
      if (!b.data.alive) continue;
      const t = THREE.MathUtils.clamp((this.stageSpawnElapsed - b.data.spawnDelay) * 4.2, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      b.mesh.scale.set(ease, ease, ease);
      if (b.data.flashTimer > 0) {
        b.data.flashTimer = Math.max(0, b.data.flashTimer - simDt);
        b.mat.emissive.setHex(0xffffff);
        b.mat.emissiveIntensity = 1.85;
      } else {
        b.mat.emissive.copy(b.baseColor);
        b.mat.emissiveIntensity = b.data.kind === 'explosive' ? 1.08 : b.data.kind === 'prism' ? 0.92 : 0.68;
      }
    }

    this.checkStageClear();
  }

  private updateBoss(simDt: number): void {
    if (!this.boss) return;
    const boss = this.boss;
    const speedScale = 1 + (boss.phase - 1) * 0.28;

    // Horizontal patrol
    boss.x += boss.vx * speedScale * simDt;
    if (boss.x > 5.4) {
      boss.x = 5.4;
      boss.vx = -Math.abs(boss.vx);
    } else if (boss.x < -5.4) {
      boss.x = -5.4;
      boss.vx = Math.abs(boss.vx);
    }

    boss.rig.group.position.set(boss.x, Math.sin(this.elapsedTime * 2.4) * 0.14, boss.z);
    boss.rig.shieldRing.rotation.y += simDt * (1.2 * speedScale);
    boss.rig.outerRing.rotation.z = Math.sin(this.elapsedTime * 1.6) * 0.2;
    boss.rig.coreMesh.rotation.y -= simDt * 1.6;
    boss.rig.coreMesh.rotation.x += simDt * 0.9;

    if (boss.hitFlashTimer > 0) {
      boss.hitFlashTimer = Math.max(0, boss.hitFlashTimer - simDt);
      boss.rig.coreMat.emissive.setHex(0xffffff);
      boss.rig.coreMat.emissiveIntensity = 3.2;
    } else {
      boss.rig.coreMat.emissive.setHex(boss.kind === 'hyperion' ? 0xa855f7 : 0xf43f5e);
      boss.rig.coreMat.emissiveIntensity = 1.85;
    }

    // Attack State Machine (idle -> telegraph -> attack -> recover)
    if (boss.attackPhase === 'idle') {
      boss.cooldownTimer -= simDt;
      boss.rig.telegraphMat.opacity = 0;
      boss.rig.laserBeam.visible = false;
      if (boss.cooldownTimer <= 0) {
        boss.attackPhase = 'telegraph';
        boss.attackTimer = 0.78;
        boss.attackKind =
          boss.kind === 'hyperion' && Math.random() < 0.55 ? 'beam' : 'barrage';
        arcadeAudio.playBossTelegraph();
      }
    } else if (boss.attackPhase === 'telegraph') {
      boss.attackTimer -= simDt;
      const pulse = 0.35 + Math.sin(this.elapsedTime * 26) * 0.25;
      boss.rig.telegraphMat.opacity = pulse;
      if (boss.attackKind === 'beam') {
        boss.rig.laserBeam.visible = true;
        boss.rig.laserBeamMat.opacity = 0.16;
        boss.rig.laserBeam.scale.x = 0.35;
      }
      if (boss.attackTimer <= 0) {
        boss.attackPhase = 'attack';
        if (boss.attackKind === 'beam') {
          boss.attackTimer = 0.9;
          this.addTrauma(0.28);
          arcadeAudio.playExplosion(true);
        } else {
          boss.attackTimer = 0.22;
          // Fire fanned plasma barrage from twin turrets
          const shots = boss.phase >= 3 ? 5 : 3;
          for (let i = 0; i < shots; i++) {
            const ang = ((i - (shots - 1) * 0.5) * 0.26);
            const spd = 8.4 + boss.phase * 1.1;
            const m = new THREE.Mesh(this.enemyProjGeo, this.enemyProjMat);
            const sx = boss.x + (i % 2 === 0 ? -2.4 : 2.4);
            m.position.set(sx, 0.55, boss.z + 1.1);
            this.scene.add(m);
            this.enemyProjectiles.push({
              x: sx,
              z: boss.z + 1.1,
              vx: Math.sin(ang) * spd,
              vz: Math.cos(ang) * spd,
              radius: 0.32,
              mesh: m,
            });
          }
          arcadeAudio.playLaser();
          this.addTrauma(0.18);
        }
      }
    } else if (boss.attackPhase === 'attack') {
      boss.attackTimer -= simDt;
      if (boss.attackKind === 'beam') {
        boss.rig.laserBeam.visible = true;
        boss.rig.laserBeam.scale.x = 1.0 + Math.sin(this.elapsedTime * 35) * 0.12;
        boss.rig.laserBeamMat.opacity = 0.72;
        // Beam damage check against paddle
        if (Math.abs(this.paddleX - boss.x) < this.paddleWidth * 0.48 + 0.55) {
          boss.attackPhase = 'recover';
          boss.attackTimer = 0.65;
          boss.rig.laserBeam.visible = false;
          if (this.shieldActive) {
            this.shieldActive = false;
            arcadeAudio.playShieldSave();
          } else {
            this.loseLife();
          }
          return;
        }
      }
      if (boss.attackTimer <= 0) {
        boss.attackPhase = 'recover';
        boss.attackTimer = 0.65;
        boss.rig.laserBeam.visible = false;
        boss.rig.telegraphMat.opacity = 0;
      }
    } else {
      boss.attackTimer -= simDt;
      if (boss.attackTimer <= 0) {
        boss.attackPhase = 'idle';
        boss.cooldownTimer = Math.max(1.5, 2.9 - boss.phase * 0.38);
      }
    }
  }

  private updateParticlesAndTrails(realDt: number): void {
    // Particles
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += realDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.x += p.vx * realDt;
      p.y += p.vy * realDt;
      p.z += p.vz * realDt;
      p.vy -= 14 * realDt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy = -p.vy * 0.35;
      }
      p.rx += realDt * 7;
      p.ry += realDt * 5;
      const ratio = 1 - p.life / p.maxLife;
      const s = p.scale * ratio;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rx, p.ry, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    // Drain scheduled cascading starburst waves
    if (this.starburstPulseTimer > 0) {
      this.starburstPulseTimer = Math.max(0, this.starburstPulseTimer - realDt);
    }
    for (let i = this.starburstQueue.length - 1; i >= 0; i--) {
      const wave = this.starburstQueue[i];
      wave.delay -= realDt;
      if (wave.delay <= 0) {
        this.emitStarburstWave(wave);
        this.starburstQueue.splice(i, 1);
      }
    }

    // Update GPU Instanced Starburst Rays (velocity-aligned faceted star needles)
    let sbDirty = false;
    for (let i = 0; i < STARBURST_COUNT; i++) {
      const ray = this.starburstRays[i];
      if (!ray.active) continue;
      sbDirty = true;
      ray.life += realDt;
      if (ray.life >= ray.maxLife) {
        ray.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.starburstMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const drag = Math.exp(-2.1 * realDt);
      ray.vx *= drag;
      ray.vy *= drag;
      ray.vz *= drag;
      ray.x += ray.vx * realDt;
      ray.y += ray.vy * realDt;
      ray.z += ray.vz * realDt;

      const t = ray.life / ray.maxLife;
      const easeOut = 1 - t * t;
      const stretch = ray.length * (0.45 + Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5) * 1.1) * easeOut;
      const thick = ray.thickness * easeOut;

      _sbDir.set(ray.vx, ray.vy, ray.vz);
      if (_sbDir.lengthSq() > 1e-4) {
        _sbDir.normalize();
        _sbQuat.setFromUnitVectors(_sbUp, _sbDir);
      } else {
        _sbQuat.identity();
      }
      _dummy.position.set(ray.x, ray.y, ray.z);
      _dummy.quaternion.copy(_sbQuat);
      _dummy.scale.set(thick, Math.max(0.01, stretch), thick);
      _dummy.updateMatrix();
      this.starburstMesh.setMatrixAt(i, _dummy.matrix);
      _tempColor.copy(ray.color).multiplyScalar(0.55 + easeOut * 1.15);
      this.starburstMesh.setColorAt(i, _tempColor);
    }
    if (sbDirty) {
      this.starburstMesh.instanceMatrix.needsUpdate = true;
      if (this.starburstMesh.instanceColor) this.starburstMesh.instanceColor.needsUpdate = true;
    }

    // Customizable glowing ball trails (per-instance color blend + velocity elongation)
    const preset = getTrailPreset(this.trailSettings.activePresetId);
    const maxLen = Math.max(1, TRAIL_LENGTH_COUNT[this.trailSettings.length]);
    let trailIdx = 0;
    for (const ball of this.balls) {
      const smashBoost = ball.powerSmashTimer > 0 || this.novaTimer > 0;
      for (let t = 0; t < ball.trail.length && trailIdx < MAX_TRAIL_INSTANCES; t++) {
        const pt = ball.trail[t];
        const frac = 1 - t / maxLen;
        const s = frac * (smashBoost ? 1.05 : 0.88) * (0.75 + this.trailSettings.ribbonIntensity * 0.25);
        _dummy.position.set(pt.x, ARENA_CONSTANTS.BALL_RADIUS + 0.06, pt.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(s, s * 0.9, s * (smashBoost ? 1.35 : 1.08));
        _dummy.updateMatrix();
        this.trailMesh.setMatrixAt(trailIdx, _dummy.matrix);

        if (smashBoost) {
          _tempColor.setHex(0xfbbf24);
        } else if (preset.rainbow) {
          _tempColor.setHSL(((this.elapsedTime * 1.1) + t * 0.1) % 1, 0.95, 0.62);
        } else {
          _tempColor.set(preset.headColor);
          _tempColorB.set(preset.tailColor);
          _tempColor.lerp(_tempColorB, t / maxLen);
        }
        this.trailMesh.setColorAt(trailIdx, _tempColor);
        trailIdx++;
      }
    }
    for (let i = trailIdx; i < MAX_TRAIL_INSTANCES; i++) {
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;

    // Dynamic Neon Ribbon Particle Emitter trailing paddle during dashes & fast zips
    const speedRatio =
      this.phase === 'playing'
        ? Math.min(1, Math.max(this.dashTimer > 0 ? 1.0 : 0, (Math.abs(this.paddleVelX) - 7) / 14))
        : 0;
    this.ribbonSampleTimer += realDt;
    if (this.ribbonSampleTimer >= 0.016) {
      this.ribbonSampleTimer = 0;
      const headEnergy = speedRatio * this.trailSettings.ribbonIntensity;
      this.ribbonHistory.pop();
      this.ribbonHistory.unshift({
        x: this.paddleX,
        z: ARENA_CONSTANTS.PADDLE_Z + 0.18,
        halfW: 0.24 + headEnergy * 0.56 + (this.dashTimer > 0 ? 0.22 : 0),
        energy: headEnergy,
      });
      // Emit trailing neon sparks during fast paddle dashes
      if (this.phase === 'playing' && (this.dashTimer > 0 || speedRatio > 0.45)) {
        const sparkCount = Math.max(1, Math.round((this.dashTimer > 0 ? 3 : 1) * this.trailSettings.sparkDensity));
        const sparkColor = preset.rainbow
          ? _tempColor.setHSL((this.elapsedTime * 1.4) % 1, 0.95, 0.65).getHex()
          : preset.sparkColor;
        this.spawnBurst(
          this.paddleX - Math.sign(this.paddleVelX || this.dashDirection) * (this.paddleWidth * 0.36),
          0.32,
          ARENA_CONSTANTS.PADDLE_Z + 0.08,
          sparkColor,
          sparkCount,
          4.2,
        );
      }
    }

    for (let i = 0; i < RIBBON_SEGMENTS; i++) {
      const node = this.ribbonHistory[i];
      node.energy = Math.max(0, node.energy - realDt * 2.4);
      const t = i / (RIBBON_SEGMENTS - 1);
      const fade = (1 - t) * Math.min(1, node.energy);
      const hw = node.halfW * (1 - t * 0.72);
      const y = 0.24;
      const trailZ = node.z + t * 0.45;
      const pIdx = i * 6;
      this.ribbonPositions[pIdx] = node.x;
      this.ribbonPositions[pIdx + 1] = y;
      this.ribbonPositions[pIdx + 2] = trailZ - hw;
      this.ribbonPositions[pIdx + 3] = node.x;
      this.ribbonPositions[pIdx + 4] = y;
      this.ribbonPositions[pIdx + 5] = trailZ + hw;

      if (preset.rainbow) {
        _tempColor.setHSL((this.elapsedTime * 0.8 + t * 0.6) % 1, 0.95, 0.6);
      } else {
        _tempColor.set(preset.headColor);
        _tempColorB.set(preset.tailColor);
        _tempColor.lerp(_tempColorB, t);
      }
      const r = _tempColor.r * fade;
      const g = _tempColor.g * fade;
      const b = _tempColor.b * fade;
      this.ribbonColors[pIdx] = r;
      this.ribbonColors[pIdx + 1] = g;
      this.ribbonColors[pIdx + 2] = b;
      this.ribbonColors[pIdx + 3] = r;
      this.ribbonColors[pIdx + 4] = g;
      this.ribbonColors[pIdx + 5] = b;
    }
    this.ribbonGeo.attributes.position.needsUpdate = true;
    this.ribbonGeo.attributes.color.needsUpdate = true;
  }

  private updateCamera(realDt: number): void {
    // Ambient starfield gentle drift
    this.arenaRig.ambientStarPoints.rotation.y += realDt * 0.015;

    if (this.phase === 'title') {
      // Atmospheric live-world orbiting flyover pan framed cleanly to the right so the left Title lockup sits in calm space
      const ang = Math.sin(this.elapsedTime * 0.24) * 0.28 - 0.34;
      const dist = 27.5;
      const targetX = Math.sin(ang) * dist * 0.56;
      const targetY = 14.4 + Math.sin(this.elapsedTime * 0.35) * 1.1;
      const targetZ = Math.cos(ang) * dist * 0.85;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 3.2, realDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 3.2, realDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, 3.2, realDt);
      this.camera.lookAt(-3.6, 0.2, -1.8);

      // Gentle ambient motion on paddle & idling ball on Title
      this.paddleRig.group.position.x = Math.sin(this.elapsedTime * 0.85) * 2.8;
      if (this.balls.length > 0) {
        this.balls[0].rig.group.position.set(
          Math.sin(this.elapsedTime * 0.85) * 2.8,
          0.18 + Math.sin(this.elapsedTime * 3.2) * 0.14,
          ARENA_CONSTANTS.PADDLE_Z - 1.15,
        );
        this.balls[0].rig.ringMesh.rotation.y += realDt * 2.4;
      }
      return;
    }

    // Active play camera with subtle paddle parallax + decaying trauma shake + FOV kick
    this.shakeTrauma = Math.max(0, this.shakeTrauma - realDt * 2.35);
    const shake = this.shakeTrauma * this.shakeTrauma;
    const ox = (Math.random() - 0.5) * 1.35 * shake;
    const oy = (Math.random() - 0.5) * 0.95 * shake;
    const oz = (Math.random() - 0.5) * 0.8 * shake;

    const parallaxX = this.paddleX * 0.14;
    const desiredX = this.camBasePos.x + parallaxX;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredX, 6, realDt) + ox;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camBasePos.y, 6, realDt) + oy;
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camBasePos.z, 6, realDt) + oz;
    this.camera.lookAt(this.camBaseLook.x + parallaxX * 0.35, this.camBaseLook.y, this.camBaseLook.z);

    this.cameraFovBoost = THREE.MathUtils.damp(this.cameraFovBoost, 0, 8, realDt);
    const targetFov = this.baseFov + this.cameraFovBoost;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const activePowerUps: ActivePowerUpStatus[] = [];
    if (this.laserTimer > 0) {
      activePowerUps.push({
        kind: 'laser',
        label: 'Lasers',
        remaining: this.laserTimer,
        duration: ARENA_CONSTANTS.POWERUP_DURATION.laser,
        color: POWERUP_META.laser.color,
      });
    }
    if (this.wideTimer > 0) {
      activePowerUps.push({
        kind: 'wide',
        label: 'Wide',
        remaining: this.wideTimer,
        duration: ARENA_CONSTANTS.POWERUP_DURATION.wide,
        color: POWERUP_META.wide.color,
      });
    }
    if (this.novaTimer > 0) {
      activePowerUps.push({
        kind: 'nova',
        label: 'Nova',
        remaining: this.novaTimer,
        duration: ARENA_CONSTANTS.POWERUP_DURATION.nova,
        color: POWERUP_META.nova.color,
      });
    }
    if (this.slowTimer > 0) {
      activePowerUps.push({
        kind: 'slow',
        label: 'Chrono',
        remaining: this.slowTimer,
        duration: ARENA_CONSTANTS.POWERUP_DURATION.slow,
        color: POWERUP_META.slow.color,
      });
    }

    const bricksLeft = this.bricks.filter((b) => b.data.alive).length;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      dailyBestScore: Math.round(this.dailyBestScore),
      dailyDayKey: this.dailyConfig?.dayKey ?? null,
      dailySeedCode: this.dailyConfig?.code ?? null,
      dailyModifiers: this.activeModifiers,
      dailyScoreMultiplier: this.mode === 'daily' && this.dailyConfig ? this.dailyConfig.scoreMultiplier : 1,
      stage: this.stage,
      stageName: this.stageName,
      lives: this.lives,
      maxLives: this.maxLives,
      combo: this.combo,
      comboTimerRatio: this.comboTimer / ARENA_CONSTANTS.COMBO_WINDOW,
      maxCombo: this.maxCombo,
      starburstTier: this.starburstTier,
      bricksLeft,
      bricksTotal: this.bricksTotal,
      ballAttached: this.balls.some((b) => b.attached),
      activePowerUps,
      shieldActive: this.shieldActive,
      boss: this.boss
        ? {
            name: this.boss.name,
            hp: Math.round(this.boss.hp),
            maxHp: this.boss.maxHp,
            phase: this.boss.phase,
            attackPhase: this.boss.attackPhase,
            attackLabel:
              this.boss.attackPhase === 'telegraph'
                ? this.boss.attackKind === 'beam'
                  ? 'Beam Lock!'
                  : 'Barrage!'
                : `Phase ${this.boss.phase}`,
          }
        : null,
      lastRunIsNewRecord: this.lastRunIsNewRecord,
      lastRunWasVictory: this.lastRunWasVictory,
      laserCharges: this.laserCharges,
      dashCooldownRatio: Math.max(0, Math.min(1, this.dashCooldown / this.dashMaxCooldown)),
      overdriveLevel: this.overdriveLevel,
      unlockedCount: Object.keys(this.achievementStore.unlocked).length,
      totalAchievements: ACHIEVEMENTS.length,
      neonShards: this.missionStore.neonShards,
      claimableMissions: this.missionStore.missions.filter((m) => !m.claimed && m.progress >= m.target).length,
      fxEnhanced: this.fxEnhanced,
      muted: arcadeAudio.isMuted(),
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private loop = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    this.elapsedTime += dt;

    if (this.impactLightTimer > 0) {
      this.impactLightTimer = Math.max(0, this.impactLightTimer - dt);
      this.impactLight.intensity = (this.impactLightTimer / 0.22) * 10;
    }

    if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      } else {
        this.updateSimulation(dt);
      }
    }

    this.updateParticlesAndTrails(dt);
    this.updateCamera(dt);

    // Compute dynamic overdrive intensity from high combos, Nova Pierce, & active boss fights
    const comboFactor = this.phase === 'playing' ? THREE.MathUtils.clamp((this.combo - 6) / 18, 0, 1) : 0;
    const novaFactor = this.novaTimer > 0 ? 0.55 : 0;
    const targetOverdrive = Math.min(1, Math.max(comboFactor, novaFactor));
    this.overdriveLevel = THREE.MathUtils.damp(this.overdriveLevel, targetOverdrive, 4.5, dt);
    this.chromaticSpike = Math.max(0, this.chromaticSpike - dt * 2.1);

    // Hyperspace starfield spin accelerates during overdrive streaks
    this.arenaRig.ambientStarPoints.rotation.y += dt * (0.015 + this.overdriveLevel * 0.14);

    // Dynamic arena rail pulse during high-combo Overdrive
    if (this.phase === 'playing' && this.overdriveLevel > 0.08) {
      const hueShift = (this.elapsedTime * 0.25) % 1;
      _tempColor.setHSL(0.52 + Math.sin(hueShift * Math.PI * 2) * 0.18, 0.92, 0.58);
      this.arenaRig.railGlowMat.emissive.lerp(_tempColor, dt * 3.5);
      this.arenaRig.railGlowMat.emissiveIntensity =
        Math.max(0.9, this.currentSkinConfig.glow * 1.85) + this.overdriveLevel * 0.95;
    }

    // Dynamic UnrealBloomPass & Chromatic Aberration post-processing
    if (this.bloomPass) {
      const shakeBloom = this.shakeTrauma * this.shakeTrauma * 0.55;
      this.bloomPass.strength = this.fxEnhanced
        ? 0.55 + this.overdriveLevel * 0.52 + shakeBloom
        : 0.32;
      this.bloomPass.threshold = this.fxEnhanced ? Math.max(0.52, 0.72 - this.overdriveLevel * 0.16) : 0.82;
    }
    if (this.overdrivePass) {
      const shakeAberr = this.shakeTrauma * this.shakeTrauma * 0.0085;
      const comboAberr = this.overdriveLevel * 0.0028 * (0.6 + 0.4 * Math.sin(this.elapsedTime * 9.0));
      const spikeAberr = this.chromaticSpike * 0.0065;
      this.overdrivePass.uniforms.uAberration.value = this.fxEnhanced
        ? Math.min(0.013, shakeAberr + comboAberr + spikeAberr)
        : 0.0;
      this.overdrivePass.uniforms.uVignetteStrength.value = 0.16 + this.overdriveLevel * 0.18;
      this.overdrivePass.uniforms.uOverdriveTint.value = this.fxEnhanced ? this.overdriveLevel : 0.0;
      this.overdrivePass.uniforms.uTime.value = this.elapsedTime;
    }

    if (this.composer && !this.isSoftwareGl) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudSyncTimer += dt;
    if (this.phase === 'playing' && this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.loop);
    } else {
      this.frameId = requestAnimationFrame(this.loop);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onBlurBound);

    this.clearDynamicEntities();
    this.arenaRig.dispose();
    this.glowTex.dispose();
    this.shadowTex.dispose();
    this.brickGeo.dispose();
    this.laserGeo.dispose();
    this.laserMat.dispose();
    this.enemyProjGeo.dispose();
    this.enemyProjMat.dispose();
    this.ribbonGeo.dispose();
    this.ribbonMat.dispose();
    this.starburstGeo.dispose();
    this.starburstMat.dispose();
    if (this.skinBundle) this.skinBundle.dispose();
    if (this.customTexture) this.customTexture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
