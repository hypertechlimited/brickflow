import * as THREE from 'three';
import { ARENA_CONSTANTS, type BossKind, type PowerUpKind } from './types';
import { POWERUP_META } from './rules';
import { createArenaFloorTexture, createRadialGlowTexture } from './proceduralSkins';

export interface PaddleRig {
  group: THREE.Group;
  bodyMat: THREE.MeshPhysicalMaterial;
  trimMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  leftCannon: THREE.Group;
  rightCannon: THREE.Group;
  thrusterGlow: THREE.Mesh;
}

export interface BallRig {
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  haloSprite: THREE.Sprite;
  shadowMesh: THREE.Mesh;
}

export interface BossRig {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  coreMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshPhysicalMaterial;
  shieldRing: THREE.Group;
  outerRing: THREE.Group;
  leftTurret: THREE.Group;
  rightTurret: THREE.Group;
  telegraphRing: THREE.Mesh;
  telegraphMat: THREE.MeshBasicMaterial;
  laserBeam: THREE.Mesh;
  laserBeamMat: THREE.MeshBasicMaterial;
}

export interface ArenaRig {
  group: THREE.Group;
  deckMat: THREE.MeshStandardMaterial;
  railGlowMat: THREE.MeshStandardMaterial;
  shieldBarrier: THREE.Mesh;
  shieldBarrierMat: THREE.MeshBasicMaterial;
  ambientStarPoints: THREE.Points;
  dispose: () => void;
}

function makeRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw, hh);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/**
 * Builds the 3D neon arcade arena enclosure, deck, rails, corner pylons, horizon grid, and floor shield.
 */
export function buildArenaGroup(maxAnisotropy: number, isSoftwareGl: boolean): ArenaRig {
  const group = new THREE.Group();
  const hw = ARENA_CONSTANTS.HALF_WIDTH;
  const topZ = ARENA_CONSTANTS.TOP_Z;
  const bottomZ = ARENA_CONSTANTS.BOTTOM_Z;
  const arenaW = hw * 2;
  const arenaL = bottomZ - topZ;
  const centerZ = (topZ + bottomZ) * 0.5;

  const floorTex = createArenaFloorTexture('#06b6d4', maxAnisotropy);
  const deckGeo = new THREE.BoxGeometry(arenaW + 0.8, 0.5, arenaL + 1.0);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex,
    roughness: 0.28,
    metalness: 0.62,
    envMapIntensity: 0.75,
  });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.set(0, -0.25, centerZ);
  deck.receiveShadow = !isSoftwareGl;
  group.add(deck);

  // Deep obsidian exterior horizon ground plane with subtle neon grid
  const outerGridGeo = new THREE.PlaneGeometry(160, 160, 1, 1);
  const outerGridMat = new THREE.MeshStandardMaterial({
    color: 0x02040a,
    roughness: 0.94,
    metalness: 0.12,
  });
  const outerGrid = new THREE.Mesh(outerGridGeo, outerGridMat);
  outerGrid.rotation.x = -Math.PI / 2;
  outerGrid.position.set(0, -1.8, -4);
  group.add(outerGrid);

  const gridHelper = new THREE.GridHelper(140, 48, 0x0c4a6e, 0x0a1122);
  gridHelper.position.set(0, -1.78, -4);
  group.add(gridHelper);

  // Metallic side & back rails (multi-part bevel trim)
  const railMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.3,
    metalness: 0.85,
  });
  const railGlowMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.9,
    roughness: 0.14,
    metalness: 0.15,
  });

  const sideRailGeo = new THREE.BoxGeometry(0.55, 0.92, arenaL + 1.0);
  const sideGlowGeo = new THREE.BoxGeometry(0.14, 0.16, arenaL + 0.6);

  for (const dir of [-1, 1]) {
    const rail = new THREE.Mesh(sideRailGeo, railMetalMat);
    rail.position.set(dir * (hw + 0.28), 0.38, centerZ);
    rail.castShadow = !isSoftwareGl;
    rail.receiveShadow = !isSoftwareGl;
    group.add(rail);

    const glowStrip = new THREE.Mesh(sideGlowGeo, railGlowMat);
    glowStrip.position.set(dir * (hw + 0.02), 0.72, centerZ);
    group.add(glowStrip);

    // Inner bumper skirt light
    const skirtGlow = new THREE.Mesh(sideGlowGeo, railGlowMat);
    skirtGlow.scale.set(0.6, 0.55, 1);
    skirtGlow.position.set(dir * (hw + 0.01), 0.12, centerZ);
    group.add(skirtGlow);

    // Segmented side ribs
    const ribGeo = new THREE.BoxGeometry(0.68, 1.08, 0.36);
    for (let z = topZ + 1.2; z <= bottomZ - 0.8; z += 4.2) {
      const rib = new THREE.Mesh(ribGeo, railMetalMat);
      rib.position.set(dir * (hw + 0.36), 0.44, z);
      group.add(rib);
    }
  }

  // Back top wall + arched energy bridge
  const backWallGeo = new THREE.BoxGeometry(arenaW + 1.3, 1.15, 0.75);
  const backWall = new THREE.Mesh(backWallGeo, railMetalMat);
  backWall.position.set(0, 0.46, topZ - 0.38);
  backWall.castShadow = !isSoftwareGl;
  group.add(backWall);

  const backGlowGeo = new THREE.BoxGeometry(arenaW + 0.2, 0.18, 0.16);
  const backGlow = new THREE.Mesh(backGlowGeo, railGlowMat);
  backGlow.position.set(0, 0.84, topZ - 0.02);
  group.add(backGlow);

  // Corner Pylons (4 composite beacons framing the arena silhouette)
  const pylonBaseGeo = new THREE.CylinderGeometry(0.58, 0.78, 1.45, 6);
  const pylonCapGeo = new THREE.OctahedronGeometry(0.32, 0);
  const corners: Array<[number, number]> = [
    [-hw - 0.42, topZ - 0.42],
    [hw + 0.42, topZ - 0.42],
    [-hw - 0.42, bottomZ + 0.3],
    [hw + 0.42, bottomZ + 0.3],
  ];
  corners.forEach(([x, z], idx) => {
    const pylon = new THREE.Mesh(pylonBaseGeo, railMetalMat);
    pylon.position.set(x, idx < 2 ? 0.82 : 0.55, z);
    group.add(pylon);

    const crystal = new THREE.Mesh(pylonCapGeo, railGlowMat);
    crystal.position.set(x, idx < 2 ? 1.85 : 1.48, z);
    group.add(crystal);
  });

  // Back distant atmospheric monument monoliths (gives awesome 3D depth on Title pan)
  const monoGeo = new THREE.BoxGeometry(1.1, 8.5, 1.1);
  const monoMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.78,
  });
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const hScale = 0.65 + (Math.abs(i) % 2) * 0.45 + Math.abs(i) * 0.14;
    const mono = new THREE.Mesh(monoGeo, monoMat);
    mono.scale.set(1, hScale, 1);
    mono.position.set(i * 5.2, -1.8 + 4.25 * hScale, topZ - 10 - Math.abs(i) * 2.4);
    group.add(mono);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.22, 1.16), railGlowMat);
    trim.position.set(i * 5.2, -1.8 + 8.5 * hScale - 0.6, topZ - 10 - Math.abs(i) * 2.4);
    group.add(trim);
  }

  // Holographic safety floor barrier (activated by SHIELD power-up)
  const shieldBarrierGeo = new THREE.BoxGeometry(arenaW, 0.36, 0.18);
  const shieldBarrierMat = new THREE.MeshBasicMaterial({
    color: 0xa78bfa,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldBarrier = new THREE.Mesh(shieldBarrierGeo, shieldBarrierMat);
  shieldBarrier.position.set(0, 0.24, bottomZ - 0.2);
  shieldBarrier.visible = false;
  group.add(shieldBarrier);

  // Subtle ambient drifting starfield dust (low vertex count, GPU friendly)
  const starCount = 240;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 76;
    starPos[i * 3 + 1] = -1.2 + Math.random() * 20;
    starPos[i * 3 + 2] = -38 + Math.random() * 62;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0x7dd3fc,
    size: 0.14,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ambientStarPoints = new THREE.Points(starGeo, starMat);
  group.add(ambientStarPoints);

  // Bottom danger line cue on deck
  const dangerLineGeo = new THREE.PlaneGeometry(arenaW, 0.08);
  const dangerLineMat = new THREE.MeshBasicMaterial({
    color: 0xf43f5e,
    transparent: true,
    opacity: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const dangerLine = new THREE.Mesh(dangerLineGeo, dangerLineMat);
  dangerLine.rotation.x = -Math.PI / 2;
  dangerLine.position.set(0, 0.015, ARENA_CONSTANTS.PADDLE_Z + 1.25);
  group.add(dangerLine);

  return {
    group,
    deckMat,
    railGlowMat,
    shieldBarrier,
    shieldBarrierMat,
    ambientStarPoints,
    dispose: () => {
      floorTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      deckGeo.dispose();
      deckMat.dispose();
      outerGridGeo.dispose();
      outerGridMat.dispose();
    },
  };
}

/**
 * Builds the composite 9-part bevel-extruded Player Paddle with extendable wings & laser cannons.
 */
export function buildPaddleGroup(isSoftwareGl: boolean): PaddleRig {
  const group = new THREE.Group();

  const bodyShape = makeRoundedRectShape(ARENA_CONSTANTS.PADDLE_BASE_WIDTH * 0.78, ARENA_CONSTANTS.PADDLE_DEPTH, 0.22);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.center();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.24,
    metalness: 0.72,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.35,
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.position.y = 0.34;
  bodyMesh.castShadow = !isSoftwareGl;
  group.add(bodyMesh);

  // Polished metallic front bumper edge
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.18,
    metalness: 0.92,
  });
  const bumperGeo = new THREE.BoxGeometry(ARENA_CONSTANTS.PADDLE_BASE_WIDTH * 0.66, 0.18, 0.12);
  const bumper = new THREE.Mesh(bumperGeo, trimMat);
  bumper.position.set(0, 0.36, -ARENA_CONSTANTS.PADDLE_DEPTH * 0.56);
  group.add(bumper);

  // Central emissive energy strip
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.6,
    roughness: 0.15,
    metalness: 0.1,
  });
  const stripGeo = new THREE.BoxGeometry(ARENA_CONSTANTS.PADDLE_BASE_WIDTH * 0.54, 0.08, 0.18);
  const strip = new THREE.Mesh(stripGeo, coreMat);
  strip.position.set(0, 0.59, -0.02);
  group.add(strip);

  // Left & Right extendable wing blades
  const makeWing = (side: -1 | 1): THREE.Group => {
    const wg = new THREE.Group();
    const wingShape = makeRoundedRectShape(0.86, 0.5, 0.14);
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    wingGeo.rotateX(Math.PI / 2);
    wingGeo.center();
    const wingMesh = new THREE.Mesh(wingGeo, trimMat);
    wingMesh.position.set(side * 0.22, 0.32, 0.02);
    wingMesh.castShadow = !isSoftwareGl;
    wg.add(wingMesh);

    const tipGlow = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.44), coreMat);
    tipGlow.position.set(side * 0.62, 0.34, 0.02);
    wg.add(tipGlow);

    wg.position.x = side * 1.18;
    return wg;
  };
  const leftWing = makeWing(-1);
  const rightWing = makeWing(1);
  group.add(leftWing, rightWing);

  // Left & Right retractable twin laser cannons
  const makeCannon = (side: -1 | 1): THREE.Group => {
    const cg = new THREE.Group();
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.52), trimMat);
    mount.position.set(0, 0.12, -0.1);
    cg.add(mount);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 0.62, 10), coreMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.18, -0.45);
    cg.add(barrel);
    cg.position.set(side * 1.05, 0.52, -0.04);
    cg.scale.set(0.01, 0.01, 0.01);
    cg.visible = false;
    return cg;
  };
  const leftCannon = makeCannon(-1);
  const rightCannon = makeCannon(1);
  group.add(leftCannon, rightCannon);

  // Under-chassis soft neon thruster plane + contact shadow
  const glowTex = createRadialGlowTexture('rgba(34,211,238,0.65)');
  const thrusterGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA_CONSTANTS.PADDLE_BASE_WIDTH * 1.15, 1.35),
    new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  thrusterGlow.rotation.x = -Math.PI / 2;
  thrusterGlow.position.y = 0.025;
  group.add(thrusterGlow);

  return {
    group,
    bodyMat,
    trimMat,
    coreMat,
    leftWing,
    rightWing,
    leftCannon,
    rightCannon,
    thrusterGlow,
  };
}

/**
 * Builds a glowing multi-part energy ball with gyro ring, halo glow, and contact shadow.
 */
export function buildBallGroup(glowTex: THREE.CanvasTexture, shadowTex: THREE.CanvasTexture): BallRig {
  const group = new THREE.Group();
  const r = ARENA_CONSTANTS.BALL_RADIUS;

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.9,
    roughness: 0.12,
    metalness: 0.25,
  });
  const coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), coreMat);
  coreMesh.position.y = r + 0.06;
  group.add(coreMesh);

  const ringMesh = new THREE.Mesh(
    new THREE.TorusGeometry(r * 1.24, 0.045, 8, 24),
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.9,
      roughness: 0.15,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.6,
    }),
  );
  ringMesh.position.y = r + 0.06;
  ringMesh.rotation.x = Math.PI * 0.35;
  group.add(ringMesh);

  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloSprite = new THREE.Sprite(haloMat);
  haloSprite.scale.set(r * 5.2, r * 5.2, 1);
  haloSprite.position.y = r + 0.06;
  group.add(haloSprite);

  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(r * 3.0, r * 3.0),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.02;
  group.add(shadowMesh);

  return { group, coreMat, ringMesh, haloSprite, shadowMesh };
}

/**
 * Builds a composite multi-part Boss Sentinel (Aegis Core or Hyperion Prism).
 */
export function buildBossGroup(kind: BossKind, isSoftwareGl: boolean): BossRig {
  const group = new THREE.Group();
  const isHyperion = kind === 'hyperion';
  const primaryHex = isHyperion ? 0xa855f7 : 0xf43f5e;
  const accentHex = isHyperion ? 0x38bdf8 : 0xfbbf24;

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: primaryHex,
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.25,
  });
  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.26,
    metalness: 0.88,
    clearcoat: 0.9,
    emissive: primaryHex,
    emissiveIntensity: 0.22,
  });

  // Central reactor core
  const coreMesh = new THREE.Mesh(
    isHyperion ? new THREE.OctahedronGeometry(1.12, 0) : new THREE.IcosahedronGeometry(1.05, 1),
    coreMat,
  );
  coreMesh.position.y = 1.05;
  coreMesh.castShadow = !isSoftwareGl;
  group.add(coreMesh);

  // Rotating shield plates
  const shieldRing = new THREE.Group();
  shieldRing.position.y = 1.05;
  const plateCount = isHyperion ? 4 : 3;
  for (let i = 0; i < plateCount; i++) {
    const ang = (Math.PI * 2 * i) / plateCount;
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(isHyperion ? 0.95 : 1.35, 0.72, 0.34),
      armorMat,
    );
    plate.position.set(Math.cos(ang) * 1.95, 0, Math.sin(ang) * 1.95);
    plate.rotation.y = -ang + Math.PI / 2;
    shieldRing.add(plate);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(isHyperion ? 0.85 : 1.2, 0.1, 0.38), coreMat);
    trim.position.set(Math.cos(ang) * 1.95, 0.3, Math.sin(ang) * 1.95);
    trim.rotation.y = -ang + Math.PI / 2;
    shieldRing.add(trim);
  }
  group.add(shieldRing);

  // Outer gimbal halo
  const outerRing = new THREE.Group();
  outerRing.position.y = 1.05;
  const torus = new THREE.Mesh(
    new THREE.TorusGeometry(2.35, 0.085, 8, 42),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.75,
    }),
  );
  torus.rotation.x = Math.PI / 2;
  outerRing.add(torus);
  group.add(outerRing);

  // Left & Right turret pods
  const makeTurret = (side: -1 | 1): THREE.Group => {
    const tg = new THREE.Group();
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.62, 1.0), armorMat);
    tg.add(housing);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.68, 10), coreMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0, 0.64);
    tg.add(muzzle);
    tg.position.set(side * 2.75, 0.78, 0.32);
    return tg;
  };
  const leftTurret = makeTurret(-1);
  const rightTurret = makeTurret(1);
  group.add(leftTurret, rightTurret);

  // Floor attack telegraph ring
  const telegraphMat = new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(new THREE.RingGeometry(2.2, 2.75, 36), telegraphMat);
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.06;
  group.add(telegraphRing);

  // Sweeping telegraph / active beam strip extending straight forward (+Z)
  const beamLen = 19.5;
  const laserBeamMat = new THREE.MeshBasicMaterial({
    color: primaryHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const laserBeam = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, beamLen), laserBeamMat);
  laserBeam.position.set(0, 0.48, beamLen * 0.5 + 1.0);
  laserBeam.visible = false;
  group.add(laserBeam);

  return {
    group,
    coreMesh,
    coreMat,
    armorMat,
    shieldRing,
    outerRing,
    leftTurret,
    rightTurret,
    telegraphRing,
    telegraphMat,
    laserBeam,
    laserBeamMat,
  };
}

/**
 * Builds a distinctive composite 3D Power-Up capsule.
 */
export function buildPowerUpGroup(kind: PowerUpKind): THREE.Group {
  const meta = POWERUP_META[kind];
  const color = new THREE.Color(meta.color);
  const group = new THREE.Group();

  const shellMat = new THREE.MeshPhysicalMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.95,
    roughness: 0.14,
    metalness: 0.35,
    clearcoat: 1.0,
  });

  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), shellMat);
  core.position.y = 0.45;
  group.add(core);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.055, 8, 22),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: color,
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.85,
    }),
  );
  ring.rotation.x = Math.PI * 0.42;
  ring.position.y = 0.45;
  group.add(ring);

  return group;
}

export interface BumperRig {
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
}

/**
 * Builds a composite mid-arena energy bumper pillar that rebounds balls with sparks and combo chimes.
 */
export function buildBumperGroup(radius: number): BumperRig {
  const group = new THREE.Group();

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.3,
    metalness: 0.88,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.85, radius, 0.24, 16), baseMat);
  base.position.y = 0.12;
  group.add(base);

  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.4,
    roughness: 0.18,
    metalness: 0.4,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.88, 0.1, 8, 24), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.34;
  group.add(ring);

  const coreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.65,
    roughness: 0.12,
    metalness: 0.2,
  });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.6, 0.28, 12), coreMat);
  cap.position.y = 0.38;
  group.add(cap);

  return { group, ringMat, coreMat };
}
