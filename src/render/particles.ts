import * as THREE from 'three';
import type { GadgetId } from '../core/types';
import type { KitchenTextureLibrary } from './textures';

export interface WaterJetUpdate {
  readonly active: boolean;
  readonly nozzlePos: THREE.Vector3;
  readonly targetPos: THREE.Vector3;
  readonly hitNormal: THREE.Vector3;
  readonly hasHit: boolean;
  /** Active gadget determines stream look: crisp aqua water vs frothy Suds Cannon foam pillows! */
  readonly gadgetId?: GadgetId;
  /** Nozzle width multiplier (from Apple Pencil pressure or Proper Cuppa buff). */
  readonly fanWidthScale?: number;
  /** True when Proper Cuppa buff adds golden tea-sparkle to the spray. */
  readonly properCuppa?: boolean;
}

export interface KitchenParticleSystem {
  readonly group: THREE.Group;
  updateWaterJet(jet: WaterJetUpdate, dtSec: number): void;
  emitSudsPuff(worldPos: THREE.Vector3, normal: THREE.Vector3, count?: number): void;
  emitSpotlessBurst(worldPos: THREE.Vector3, radius?: number): void;
  emitTeaClinkBurst(worldPos: THREE.Vector3): void;
  emitHeartBurst(worldPos: THREE.Vector3): void;
  emitCropSplashBurst(worldPos: THREE.Vector3): void;
  emitKettleHopPuff?(worldPos: THREE.Vector3): void;
  emitPipFirefly(worldPos: THREE.Vector3): void;
  setAmbientKitchenEnabled(enabled: boolean): void;
  setTeaMugAnchors(herMugTop: THREE.Vector3, hisMugTop: THREE.Vector3): void;
  setRoastChimneyAnchor(chimneyTop: THREE.Vector3, calmed: boolean): void;
  setProperCuppaActive(active: boolean): void;
  setReducedMotion(reduced: boolean): void;
  update(dtSec: number): void;
  dispose(): void;
}

const STREAM_SEGMENTS = 18;
const STREAM_RADIAL_SEGS = 6;
const MAX_DROPLETS = 160;
const MAX_BUBBLES = 96;
const MAX_SPARKLES = 128;
const MAX_STEAM = 72;

// Preallocated reusable scratch vectors/matrices (zero per-frame GC)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();

/**
 * Pooled, zero-allocation particle & water-jet system for the Stage 1 Kitchen:
 * 1. Curved pressurized water-jet stream mesh (1 draw call)
 * 2. Splash droplets + mist (1 Points draw call)
 * 3. Plump iridescent soap suds bubbles (1 InstancedMesh draw call)
 * 4. Celebratory golden-mint sparkles + Pip fireflies (1 Points draw call)
 * 5. Tea-mug steam wisps + Sunday Roast 2.0 comical puffing smoke (1 Points draw call)
 * Total: only 5 draw calls for all dynamic kitchen particles!
 */
export function createKitchenParticleSystem(textures: KitchenTextureLibrary): KitchenParticleSystem {
  const group = new THREE.Group();
  group.name = 'KitchenParticles';

  let reducedMotion = false;
  let properCuppaActive = false;
  let roastCalmed = false;
  let ambientKitchenEnabled = true;
  let elapsed = 0;

  const herMugTop = new THREE.Vector3(1.9, 0.95, 0.55);
  const hisMugTop = new THREE.Vector3(2.3, 1.0, 0.55);
  const roastChimneyTop = new THREE.Vector3(-3.35, 1.85, -0.55);

  // -------------------------------------------------------------------------
  // 1. Curved Pressurized Water-Jet Ribbon Tube (single dynamic BufferGeometry)
  // -------------------------------------------------------------------------
  const ringVerts = STREAM_RADIAL_SEGS + 1;
  const jetPositions = new Float32Array((STREAM_SEGMENTS + 1) * ringVerts * 3);
  const jetUvs = new Float32Array((STREAM_SEGMENTS + 1) * ringVerts * 2);
  const jetIndices: number[] = [];

  for (let i = 0; i <= STREAM_SEGMENTS; i += 1) {
    const t = i / STREAM_SEGMENTS;
    for (let j = 0; j <= STREAM_RADIAL_SEGS; j += 1) {
      const u = j / STREAM_RADIAL_SEGS;
      const idx = (i * ringVerts + j) * 2;
      jetUvs[idx] = u;
      jetUvs[idx + 1] = t;
    }
  }
  for (let i = 0; i < STREAM_SEGMENTS; i += 1) {
    for (let j = 0; j < STREAM_RADIAL_SEGS; j += 1) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      jetIndices.push(a, b, d, b, c, d);
    }
  }

  const jetGeo = new THREE.BufferGeometry();
  const jetPosAttr = new THREE.BufferAttribute(jetPositions, 3);
  jetPosAttr.setUsage(THREE.DynamicDrawUsage);
  jetGeo.setAttribute('position', jetPosAttr);
  jetGeo.setAttribute('uv', new THREE.BufferAttribute(jetUvs, 2));
  jetGeo.setIndex(jetIndices);

  const jetMat = new THREE.MeshBasicMaterial({
    color: '#D4FAFF',
    map: textures.whitePixel,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const jetMesh = new THREE.Mesh(jetGeo, jetMat);
  jetMesh.frustumCulled = false;
  jetMesh.visible = false;
  jetMesh.renderOrder = 4;
  group.add(jetMesh);

  // Bright frothy impact ring disc at splash contact
  const splashDiscGeo = new THREE.CircleGeometry(0.19, 16);
  const splashDiscMat = new THREE.MeshBasicMaterial({
    color: '#F4FFFF',
    map: textures.softParticle,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const splashDisc = new THREE.Mesh(splashDiscGeo, splashDiscMat);
  splashDisc.visible = false;
  splashDisc.renderOrder = 5;
  group.add(splashDisc);

  // -------------------------------------------------------------------------
  // 2. Pooled Water Droplets (Points)
  // -------------------------------------------------------------------------
  const dropPos = new Float32Array(MAX_DROPLETS * 3);
  const dropVel = new Float32Array(MAX_DROPLETS * 3);
  const dropLife = new Float32Array(MAX_DROPLETS);
  const dropMaxLife = new Float32Array(MAX_DROPLETS);
  const dropCol = new Float32Array(MAX_DROPLETS * 3);
  let dropCursor = 0;

  const dropGeo = new THREE.BufferGeometry();
  const dropPosAttr = new THREE.BufferAttribute(dropPos, 3);
  dropPosAttr.setUsage(THREE.DynamicDrawUsage);
  const dropColAttr = new THREE.BufferAttribute(dropCol, 3);
  dropColAttr.setUsage(THREE.DynamicDrawUsage);
  dropGeo.setAttribute('position', dropPosAttr);
  dropGeo.setAttribute('color', dropColAttr);

  const dropMat = new THREE.PointsMaterial({
    size: 0.14,
    map: textures.softParticle,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const dropPoints = new THREE.Points(dropGeo, dropMat);
  dropPoints.frustumCulled = false;
  dropPoints.renderOrder = 5;
  group.add(dropPoints);

  // Park unused droplets far below floor
  for (let i = 0; i < MAX_DROPLETS; i += 1) {
    dropPos[i * 3 + 1] = -99;
  }

  // -------------------------------------------------------------------------
  // 3. Plump Iridescent Soap Suds Bubbles (InstancedMesh)
  // -------------------------------------------------------------------------
  const bubbleGeo = new THREE.SphereGeometry(1, 10, 8);
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: '#F3FFFC',
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.86,
    emissive: '#B6F2E8',
    emissiveIntensity: 0.18,
  });
  const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, MAX_BUBBLES);
  bubbleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bubbleMesh.frustumCulled = false;
  group.add(bubbleMesh);

  const bubPos = new Float32Array(MAX_BUBBLES * 3);
  const bubVel = new Float32Array(MAX_BUBBLES * 3);
  const bubLife = new Float32Array(MAX_BUBBLES);
  const bubMaxLife = new Float32Array(MAX_BUBBLES);
  const bubRadius = new Float32Array(MAX_BUBBLES);
  let bubCursor = 0;

  // Hide all bubbles initially
  _scale.set(0, 0, 0);
  _mat4.compose(_vecA.set(0, -99, 0), _quat.identity(), _scale);
  for (let i = 0; i < MAX_BUBBLES; i += 1) {
    bubbleMesh.setMatrixAt(i, _mat4);
  }
  bubbleMesh.instanceMatrix.needsUpdate = true;

  // -------------------------------------------------------------------------
  // 4. Golden-Mint Celebratory Sparkles & Pip Fireflies (Points)
  // -------------------------------------------------------------------------
  const sparkPos = new Float32Array(MAX_SPARKLES * 3);
  const sparkVel = new Float32Array(MAX_SPARKLES * 3);
  const sparkLife = new Float32Array(MAX_SPARKLES);
  const sparkMaxLife = new Float32Array(MAX_SPARKLES);
  const sparkCol = new Float32Array(MAX_SPARKLES * 3);
  let sparkCursor = 0;

  for (let i = 0; i < MAX_SPARKLES; i += 1) {
    sparkPos[i * 3 + 1] = -99;
  }

  const sparkGeo = new THREE.BufferGeometry();
  const sparkPosAttr = new THREE.BufferAttribute(sparkPos, 3);
  sparkPosAttr.setUsage(THREE.DynamicDrawUsage);
  const sparkColAttr = new THREE.BufferAttribute(sparkCol, 3);
  sparkColAttr.setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute('position', sparkPosAttr);
  sparkGeo.setAttribute('color', sparkColAttr);

  const sparkMat = new THREE.PointsMaterial({
    size: 0.24,
    map: textures.sparkleParticle,
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  sparkPoints.renderOrder = 6;
  group.add(sparkPoints);

  // -------------------------------------------------------------------------
  // 5. Rising Tea-Mug Steam Wisps & Sunday Roast 2.0 Puffing Smoke (Points)
  // -------------------------------------------------------------------------
  const steamPos = new Float32Array(MAX_STEAM * 3);
  const steamVel = new Float32Array(MAX_STEAM * 3);
  const steamLife = new Float32Array(MAX_STEAM);
  const steamMaxLife = new Float32Array(MAX_STEAM);
  const steamCol = new Float32Array(MAX_STEAM * 3);
  let steamCursor = 0;

  for (let i = 0; i < MAX_STEAM; i += 1) {
    steamPos[i * 3 + 1] = -99;
  }

  const steamGeo = new THREE.BufferGeometry();
  const steamPosAttr = new THREE.BufferAttribute(steamPos, 3);
  steamPosAttr.setUsage(THREE.DynamicDrawUsage);
  const steamColAttr = new THREE.BufferAttribute(steamCol, 3);
  steamColAttr.setUsage(THREE.DynamicDrawUsage);
  steamGeo.setAttribute('position', steamPosAttr);
  steamGeo.setAttribute('color', steamColAttr);

  const steamMat = new THREE.PointsMaterial({
    size: 0.26,
    map: textures.softParticle,
    vertexColors: true,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const steamPoints = new THREE.Points(steamGeo, steamMat);
  steamPoints.frustumCulled = false;
  steamPoints.renderOrder = 3;
  group.add(steamPoints);

  // Timers for ambient emission
  let dropSpawnAccum = 0;
  let teaSteamAccum = 0;
  let roastPuffAccum = 0;

  const spawnDroplet = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    g: number,
    b: number,
  ): void => {
    const i = dropCursor;
    dropCursor = (dropCursor + 1) % MAX_DROPLETS;
    const o = i * 3;
    dropPos[o] = x;
    dropPos[o + 1] = y;
    dropPos[o + 2] = z;
    dropVel[o] = vx;
    dropVel[o + 1] = vy;
    dropVel[o + 2] = vz;
    dropLife[i] = life;
    dropMaxLife[i] = life;
    dropCol[o] = r;
    dropCol[o + 1] = g;
    dropCol[o + 2] = b;
  };

  const spawnBubble = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    radius: number,
    life: number,
  ): void => {
    const i = bubCursor;
    bubCursor = (bubCursor + 1) % MAX_BUBBLES;
    const o = i * 3;
    bubPos[o] = x;
    bubPos[o + 1] = y;
    bubPos[o + 2] = z;
    bubVel[o] = vx;
    bubVel[o + 1] = vy;
    bubVel[o + 2] = vz;
    bubRadius[i] = radius;
    bubLife[i] = life;
    bubMaxLife[i] = life;
  };

  const spawnSparkle = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    g: number,
    b: number,
  ): void => {
    const i = sparkCursor;
    sparkCursor = (sparkCursor + 1) % MAX_SPARKLES;
    const o = i * 3;
    sparkPos[o] = x;
    sparkPos[o + 1] = y;
    sparkPos[o + 2] = z;
    sparkVel[o] = vx;
    sparkVel[o + 1] = vy;
    sparkVel[o + 2] = vz;
    sparkLife[i] = life;
    sparkMaxLife[i] = life;
    sparkCol[o] = r;
    sparkCol[o + 1] = g;
    sparkCol[o + 2] = b;
  };

  const spawnSteam = (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    r: number,
    g: number,
    b: number,
  ): void => {
    const i = steamCursor;
    steamCursor = (steamCursor + 1) % MAX_STEAM;
    const o = i * 3;
    steamPos[o] = x;
    steamPos[o + 1] = y;
    steamPos[o + 2] = z;
    steamVel[o] = vx;
    steamVel[o + 1] = vy;
    steamVel[o + 2] = vz;
    steamLife[i] = life;
    steamMaxLife[i] = life;
    steamCol[o] = r;
    steamCol[o + 1] = g;
    steamCol[o + 2] = b;
  };

  const updateWaterJet = (jet: WaterJetUpdate, dtSec: number): void => {
    if (!jet.active) {
      jetMesh.visible = false;
      splashDisc.visible = false;
      return;
    }

    jetMesh.visible = true;
    const isSuds = jet.gadgetId === 'suds_cannon';
    const isLance = jet.gadgetId === 'pressure_lance';
    const isSteam = jet.gadgetId === 'steam_wand';
    const isWhisk = jet.gadgetId === 'whisk_spinner';
    const isGale = jet.gadgetId === 'gale_bellows';
    const isPrism = jet.gadgetId === 'prism_sprayer';
    const fanScale =
      (jet.fanWidthScale ?? 1.0) *
      (isSuds ? 1.42 : isLance ? 0.56 : isSteam ? 1.65 : isWhisk ? 1.52 : isGale ? 1.78 : isPrism ? 1.68 : 1.0);
    const cuppa = jet.properCuppa ?? properCuppaActive;
    if (isPrism) {
      // Joyful pastel rainbow hue cycle along Rainbow Prism Sprayer ribbon!
      jetMat.color.setHSL((elapsed * 0.45) % 1.0, 0.72, 0.8);
    } else {
      jetMat.color.set(
        isSuds
          ? '#F3FFF9'
          : isLance
            ? '#AEFFF2'
            : isSteam
              ? '#FFF2CC'
              : isWhisk
                ? '#D6FFF2'
                : isGale
                  ? '#E6F5FF'
                  : cuppa
                    ? '#E8FCFF'
                    : '#C8F6FF',
      );
    }

    // Compute smooth bright pressurized arc (Pressure Lance = crisp straight; Gale Bellows / Prism = sweeping ribbons!)
    const start = jet.nozzlePos;
    const end = jet.targetPos;
    const dist = start.distanceTo(end);
    const arcLift = isLance
      ? Math.min(0.14, 0.03 + dist * 0.025)
      : isSteam || isGale
        ? Math.min(0.55, 0.18 + dist * 0.12)
        : Math.min(isSuds ? 0.62 : 0.46, (isSuds ? 0.22 : 0.12) + dist * (isSuds ? 0.14 : 0.11));

    _vecC.subVectors(end, start).normalize();
    _side.crossVectors(_vecC, _up);
    if (_side.lengthSq() < 0.001) {
      _side.set(1, 0, 0);
    } else {
      _side.normalize();
    }
    const localUp = _vecB.crossVectors(_side, _vecC).normalize();

    for (let i = 0; i <= STREAM_SEGMENTS; i += 1) {
      const t = i / STREAM_SEGMENTS;
      const omt = 1 - t;
      // Parabolic arch + subtle joyful pressurized wiggle
      const wobble = reducedMotion ? 0 : Math.sin(elapsed * 28 - t * 11) * 0.011 * t;
      const cx = start.x * omt + end.x * t + _side.x * wobble;
      const cy = start.y * omt + end.y * t + Math.sin(t * Math.PI) * arcLift;
      const cz = start.z * omt + end.z * t + _side.z * wobble;

      const radius = (0.025 + t * 0.058) * fanScale;

      for (let j = 0; j <= STREAM_RADIAL_SEGS; j += 1) {
        const ang = (j / STREAM_RADIAL_SEGS) * Math.PI * 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const idx = (i * ringVerts + j) * 3;
        jetPositions[idx] = cx + (_side.x * cosA + localUp.x * sinA) * radius;
        jetPositions[idx + 1] = cy + (_side.y * cosA + localUp.y * sinA) * radius;
        jetPositions[idx + 2] = cz + (_side.z * cosA + localUp.z * sinA) * radius;
      }
    }
    jetPosAttr.needsUpdate = true;

    // Orient bright splash foam disc on impact surface
    if (jet.hasHit) {
      splashDisc.visible = true;
      splashDisc.position.copy(end).addScaledVector(jet.hitNormal, 0.018);
      _vecA.copy(splashDisc.position).add(jet.hitNormal);
      splashDisc.lookAt(_vecA);
      const pulse = (0.85 + 0.25 * Math.sin(elapsed * 24)) * fanScale;
      splashDisc.scale.set(pulse, pulse, 1);

      // Emit bouncing water droplets or plump soap foam pillows along Suds Cannon arc!
      dropSpawnAccum += dtSec * (reducedMotion ? 32 : 70);
      while (dropSpawnAccum >= 1) {
        dropSpawnAccum -= 1;
        const rx = (Math.random() - 0.5) * 1.4;
        const ry = 0.4 + Math.random() * 1.2;
        const rz = (Math.random() - 0.5) * 1.4;
        spawnDroplet(
          end.x + jet.hitNormal.x * 0.03,
          end.y + jet.hitNormal.y * 0.03,
          end.z + jet.hitNormal.z * 0.03,
          jet.hitNormal.x * 0.8 + rx,
          jet.hitNormal.y * 0.8 + ry,
          jet.hitNormal.z * 0.8 + rz,
          0.26 + Math.random() * 0.22,
          isSuds ? 0.96 : cuppa ? 0.98 : 0.78,
          isSuds ? 1.0 : cuppa ? 0.96 : 0.95,
          isSuds ? 0.98 : cuppa ? 0.82 : 1.0,
        );
      }

      if ((isSuds || isWhisk) && Math.random() < dtSec * (reducedMotion ? 8 : 22)) {
        spawnBubble(
          end.x + jet.hitNormal.x * 0.06 + (Math.random() - 0.5) * (isWhisk ? 0.42 : 0.22),
          end.y + jet.hitNormal.y * 0.06 + (Math.random() - 0.5) * 0.18,
          end.z + jet.hitNormal.z * 0.06 + (Math.random() - 0.5) * (isWhisk ? 0.42 : 0.22),
          jet.hitNormal.x * 0.4 + (Math.random() - 0.5) * (isWhisk ? 1.0 : 0.65),
          0.45 + Math.random() * 0.7,
          jet.hitNormal.z * 0.4 + (Math.random() - 0.5) * (isWhisk ? 1.0 : 0.65),
          0.045 + Math.random() * 0.055,
          0.75 + Math.random() * 0.65,
        );
      }

      if ((isSteam || isGale) && Math.random() < dtSec * (reducedMotion ? 10 : 26)) {
        spawnSteam(
          end.x + (Math.random() - 0.5) * 0.34,
          end.y + 0.05,
          end.z + (Math.random() - 0.5) * 0.34,
          (Math.random() - 0.5) * (isGale ? 1.1 : 0.45),
          0.55 + Math.random() * 0.65,
          (Math.random() - 0.5) * (isGale ? 1.1 : 0.45),
          0.7 + Math.random() * 0.45,
          isGale ? 0.92 : 1.0,
          isGale ? 0.97 : 0.95,
          isGale ? 1.0 : 0.8,
        );
      }

      if (isPrism && Math.random() < dtSec * (reducedMotion ? 14 : 34)) {
        _color.setHSL((elapsed * 0.9 + Math.random() * 0.4) % 1.0, 0.82, 0.72);
        spawnSparkle(
          end.x + (Math.random() - 0.5) * 0.36,
          end.y + 0.08,
          end.z + (Math.random() - 0.5) * 0.36,
          (Math.random() - 0.5) * 0.9,
          0.7 + Math.random() * 0.9,
          (Math.random() - 0.5) * 0.9,
          0.65,
          _color.r,
          _color.g,
          _color.b,
        );
      }

      if (cuppa && Math.random() < dtSec * 12) {
        spawnSparkle(
          end.x + (Math.random() - 0.5) * 0.16,
          end.y + 0.06,
          end.z + (Math.random() - 0.5) * 0.16,
          (Math.random() - 0.5) * 0.4,
          0.5 + Math.random() * 0.6,
          (Math.random() - 0.5) * 0.4,
          0.45,
          1.0,
          0.9,
          0.45,
        );
      }
    } else {
      splashDisc.visible = false;
    }
  };

  const emitSudsPuff = (worldPos: THREE.Vector3, normal: THREE.Vector3, count = 3): void => {
    const actual = reducedMotion ? Math.max(1, Math.ceil(count * 0.5)) : count;
    for (let k = 0; k < actual; k += 1) {
      spawnBubble(
        worldPos.x + normal.x * 0.04 + (Math.random() - 0.5) * 0.12,
        worldPos.y + normal.y * 0.04 + (Math.random() - 0.5) * 0.1,
        worldPos.z + normal.z * 0.04 + (Math.random() - 0.5) * 0.12,
        normal.x * 0.35 + (Math.random() - 0.5) * 0.45,
        0.35 + Math.random() * 0.55,
        normal.z * 0.35 + (Math.random() - 0.5) * 0.45,
        0.028 + Math.random() * 0.04,
        0.65 + Math.random() * 0.65,
      );
    }
  };

  const emitSpotlessBurst = (worldPos: THREE.Vector3, radius = 0.65): void => {
    const starCount = reducedMotion ? 16 : 36;
    const bubbleCount = reducedMotion ? 8 : 18;
    for (let k = 0; k < starCount; k += 1) {
      const ang = (k / starCount) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 0.8 + Math.random() * 1.4;
      const isGold = k % 2 === 0;
      spawnSparkle(
        worldPos.x + Math.cos(ang) * radius * 0.35,
        worldPos.y + (Math.random() - 0.2) * 0.35,
        worldPos.z + Math.sin(ang) * radius * 0.35,
        Math.cos(ang) * spd,
        1.1 + Math.random() * 1.4,
        Math.sin(ang) * spd,
        0.85 + Math.random() * 0.55,
        isGold ? 1.0 : 0.62,
        isGold ? 0.88 : 0.99,
        isGold ? 0.36 : 0.84,
      );
    }
    for (let k = 0; k < bubbleCount; k += 1) {
      const ang = Math.random() * Math.PI * 2;
      spawnBubble(
        worldPos.x + Math.cos(ang) * radius * 0.4,
        worldPos.y + Math.random() * 0.3,
        worldPos.z + Math.sin(ang) * radius * 0.4,
        Math.cos(ang) * (0.4 + Math.random() * 0.7),
        0.7 + Math.random() * 0.9,
        Math.sin(ang) * (0.4 + Math.random() * 0.7),
        0.042 + Math.random() * 0.045,
        0.95 + Math.random() * 0.65,
      );
    }
  };

  const emitTeaClinkBurst = (worldPos: THREE.Vector3): void => {
    for (let k = 0; k < 18; k += 1) {
      const ang = (k / 18) * Math.PI * 2;
      spawnSparkle(
        worldPos.x,
        worldPos.y,
        worldPos.z,
        Math.cos(ang) * 0.75,
        0.65 + Math.random() * 0.65,
        Math.sin(ang) * 0.75,
        0.7 + Math.random() * 0.35,
        1.0,
        0.89,
        0.48,
      );
    }
  };

  const emitHeartBurst = (worldPos: THREE.Vector3): void => {
    const count = reducedMotion ? 10 : 20;
    for (let k = 0; k < count; k += 1) {
      const ang = (k / count) * Math.PI * 2;
      const rosy = k % 2 === 0;
      spawnSparkle(
        worldPos.x + Math.cos(ang) * 0.18,
        worldPos.y + 0.25,
        worldPos.z + Math.sin(ang) * 0.18,
        Math.cos(ang) * 0.55,
        0.85 + Math.random() * 0.7,
        Math.sin(ang) * 0.55,
        0.85 + Math.random() * 0.4,
        1.0,
        rosy ? 0.48 : 0.88,
        rosy ? 0.64 : 0.45,
      );
    }
  };

  const emitCropSplashBurst = (worldPos: THREE.Vector3): void => {
    const count = reducedMotion ? 8 : 16;
    for (let k = 0; k < count; k += 1) {
      const ang = Math.random() * Math.PI * 2;
      spawnSparkle(
        worldPos.x + (Math.random() - 0.5) * 0.5,
        worldPos.y + 0.15,
        worldPos.z + (Math.random() - 0.5) * 0.5,
        Math.cos(ang) * 0.45,
        0.7 + Math.random() * 0.6,
        Math.sin(ang) * 0.45,
        0.65 + Math.random() * 0.35,
        0.55,
        0.96,
        0.78,
      );
    }
  };

  const emitKettleHopPuff = (worldPos: THREE.Vector3): void => {
    const steamCount = reducedMotion ? 6 : 14;
    for (let k = 0; k < steamCount; k += 1) {
      const ang = (k / steamCount) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 0.65 + Math.random() * 0.75;
      spawnSteam(
        worldPos.x + Math.cos(ang) * 0.16,
        worldPos.y + 0.12,
        worldPos.z + Math.sin(ang) * 0.16,
        Math.cos(ang) * spd,
        0.45 + Math.random() * 0.65,
        Math.sin(ang) * spd,
        0.65 + Math.random() * 0.35,
        0.98,
        0.97,
        0.92,
      );
    }
    for (let k = 0; k < (reducedMotion ? 4 : 10); k += 1) {
      const ang = Math.random() * Math.PI * 2;
      spawnSparkle(
        worldPos.x + Math.cos(ang) * 0.2,
        worldPos.y + 0.18,
        worldPos.z + Math.sin(ang) * 0.2,
        Math.cos(ang) * 0.8,
        0.85 + Math.random() * 0.6,
        Math.sin(ang) * 0.8,
        0.55,
        1.0,
        0.88,
        0.44,
      );
    }
  };

  const emitPipFirefly = (worldPos: THREE.Vector3): void => {
    spawnSparkle(
      worldPos.x + (Math.random() - 0.5) * 0.2,
      worldPos.y + (Math.random() - 0.5) * 0.2,
      worldPos.z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 0.25,
      0.32 + Math.random() * 0.25,
      (Math.random() - 0.5) * 0.25,
      0.55 + Math.random() * 0.3,
      1.0,
      0.86,
      0.32,
    );
  };

  const update = (dtSec: number): void => {
    const dt = Math.min(dtSec, 0.05);
    elapsed += dt;

    // 1. Ambient rising steam wisps from Her Mint-Green Bee Mug & His Striped Tankard (Kitchen zone only)
    if (ambientKitchenEnabled) {
      teaSteamAccum += dt * (reducedMotion ? 2.5 : 5.5);
      while (teaSteamAccum >= 1) {
        teaSteamAccum -= 1;
        const useHer = Math.random() > 0.5;
        const src = useHer ? herMugTop : hisMugTop;
        const tintGold = properCuppaActive && Math.random() > 0.45;
        spawnSteam(
          src.x + (Math.random() - 0.5) * 0.035,
          src.y,
          src.z + (Math.random() - 0.5) * 0.035,
          (Math.random() - 0.5) * 0.06,
          0.28 + Math.random() * 0.14,
          (Math.random() - 0.5) * 0.06,
          1.45 + Math.random() * 0.55,
          tintGold ? 1.0 : 0.99,
          tintGold ? 0.92 : 0.97,
          tintGold ? 0.68 : 0.92,
        );
      }

      // 2. Comical Sunday Roast 2.0 rhythmic steam/smoke puffs
      roastPuffAccum += dt * (roastCalmed ? 1.6 : reducedMotion ? 3.2 : 6.2);
      while (roastPuffAccum >= 1) {
        roastPuffAccum -= 1;
        const warmTint = roastCalmed ? 0.96 : 0.72 + Math.random() * 0.14;
        spawnSteam(
          roastChimneyTop.x + (Math.random() - 0.5) * 0.09,
          roastChimneyTop.y,
          roastChimneyTop.z + (Math.random() - 0.5) * 0.09,
          (Math.random() - 0.5) * 0.22,
          roastCalmed ? 0.42 : 0.68 + Math.random() * 0.35,
          (Math.random() - 0.5) * 0.22,
          roastCalmed ? 1.3 : 1.7 + Math.random() * 0.6,
          warmTint,
          roastCalmed ? 0.95 : warmTint * 0.91,
          roastCalmed ? 0.92 : warmTint * 0.82,
        );
      }
    }

    // 3. Step droplets
    for (let i = 0; i < MAX_DROPLETS; i += 1) {
      if (dropLife[i] <= 0) continue;
      dropLife[i] -= dt;
      const o = i * 3;
      if (dropLife[i] <= 0) {
        dropPos[o + 1] = -99;
      } else {
        dropVel[o + 1] -= 4.8 * dt;
        dropPos[o] += dropVel[o] * dt;
        dropPos[o + 1] += dropVel[o + 1] * dt;
        dropPos[o + 2] += dropVel[o + 2] * dt;
      }
    }
    dropPosAttr.needsUpdate = true;
    dropColAttr.needsUpdate = true;

    // 4. Step plump soap suds bubbles (InstancedMesh)
    let anyBubblesUpdated = false;
    for (let i = 0; i < MAX_BUBBLES; i += 1) {
      if (bubLife[i] <= 0) continue;
      anyBubblesUpdated = true;
      bubLife[i] -= dt;
      const o = i * 3;
      if (bubLife[i] <= 0) {
        _scale.set(0, 0, 0);
        _mat4.compose(_vecA.set(0, -99, 0), _quat.identity(), _scale);
        bubbleMesh.setMatrixAt(i, _mat4);
      } else {
        const ratio = bubLife[i] / Math.max(0.001, bubMaxLife[i]);
        bubVel[o] *= 1 - dt * 1.4;
        bubVel[o + 2] *= 1 - dt * 1.4;
        bubPos[o] += (bubVel[o] + Math.sin(elapsed * 5 + i) * 0.08) * dt;
        bubPos[o + 1] += bubVel[o + 1] * dt;
        bubPos[o + 2] += (bubVel[o + 2] + Math.cos(elapsed * 4.5 + i) * 0.08) * dt;

        // Pop-in gently then swell slightly before popping
        const age = 1 - ratio;
        const sizeCurve = age < 0.15 ? age / 0.15 : ratio < 0.18 ? ratio / 0.18 : 1.0;
        const r = bubRadius[i] * sizeCurve;
        _vecA.set(bubPos[o], bubPos[o + 1], bubPos[o + 2]);
        _scale.set(r, r * 0.94, r);
        _mat4.compose(_vecA, _quat.identity(), _scale);
        bubbleMesh.setMatrixAt(i, _mat4);
      }
    }
    if (anyBubblesUpdated) {
      bubbleMesh.instanceMatrix.needsUpdate = true;
    }

    // 5. Step celebratory sparkles
    for (let i = 0; i < MAX_SPARKLES; i += 1) {
      if (sparkLife[i] <= 0) continue;
      sparkLife[i] -= dt;
      const o = i * 3;
      if (sparkLife[i] <= 0) {
        sparkPos[o + 1] = -99;
      } else {
        sparkVel[o + 1] -= 1.2 * dt;
        sparkPos[o] += sparkVel[o] * dt;
        sparkPos[o + 1] += sparkVel[o + 1] * dt;
        sparkPos[o + 2] += sparkVel[o + 2] * dt;
        const fade = Math.min(1, (sparkLife[i] / Math.max(0.001, sparkMaxLife[i])) * 1.4);
        _color.setRGB(sparkCol[o] * fade, sparkCol[o + 1] * fade, sparkCol[o + 2] * fade);
      }
    }
    sparkPosAttr.needsUpdate = true;
    sparkColAttr.needsUpdate = true;

    // 6. Step tea & Sunday Roast steam wisps
    for (let i = 0; i < MAX_STEAM; i += 1) {
      if (steamLife[i] <= 0) continue;
      steamLife[i] -= dt;
      const o = i * 3;
      if (steamLife[i] <= 0) {
        steamPos[o + 1] = -99;
      } else {
        steamPos[o] += (steamVel[o] + Math.sin(elapsed * 2.4 + i) * 0.05) * dt;
        steamPos[o + 1] += steamVel[o + 1] * dt;
        steamPos[o + 2] += (steamVel[o + 2] + Math.cos(elapsed * 2.1 + i) * 0.05) * dt;
      }
    }
    steamPosAttr.needsUpdate = true;
    steamColAttr.needsUpdate = true;
  };

  return {
    group,
    updateWaterJet,
    emitSudsPuff,
    emitSpotlessBurst,
    emitTeaClinkBurst,
    emitHeartBurst,
    emitCropSplashBurst,
    emitKettleHopPuff,
    emitPipFirefly,
    setAmbientKitchenEnabled(enabled) {
      ambientKitchenEnabled = enabled;
    },
    setTeaMugAnchors(herTop, hisTop) {
      herMugTop.copy(herTop);
      hisMugTop.copy(hisTop);
    },
    setRoastChimneyAnchor(chimneyTop, calmed) {
      roastChimneyTop.copy(chimneyTop);
      roastCalmed = calmed;
    },
    setProperCuppaActive(active) {
      properCuppaActive = active;
    },
    setReducedMotion(reduced) {
      reducedMotion = reduced;
    },
    update,
    dispose() {
      jetGeo.dispose();
      jetMat.dispose();
      splashDiscGeo.dispose();
      splashDiscMat.dispose();
      dropGeo.dispose();
      dropMat.dispose();
      bubbleGeo.dispose();
      bubbleMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      steamGeo.dispose();
      steamMat.dispose();
    },
  };
}
