import * as THREE from 'three';
import type { GameState } from '../core/gameState';
import { decodeHalfWashedMask } from '../core/maskCodec';
import type {
  FrameInputState,
  HalfWashedMaskSnapshot,
  PlayerSettings,
  SaveData,
  SurfaceMaterialSound,
  Vec3Tuple,
} from '../core/types';
import {
  createKitchenParticleSystem,
  type KitchenParticleSystem,
} from '../render/particles';
import {
  BramblewickRenderer,
  createKitchenLightingRig,
  type RendererPerfStats,
  type WebGLMode,
} from '../render/renderer';
import { createKitchenTextureLibrary } from '../render/textures';
import type { WashStampDelta } from '../render/washableMaterial';
import {
  createBramCharacter,
  createMarenCharacter,
  createPipCharacter,
} from './characters';
import {
  buildFarmhouseKitchenScene,
  type KitchenObstacleBox,
  type KitchenPoiKind,
  type KitchenSurfaceConfigOverride,
} from './kitchenScene';

export interface WashAimHit {
  readonly surfaceId: string;
  readonly displayName: string;
  readonly material: SurfaceMaterialSound;
  readonly u: number;
  readonly v: number;
  readonly worldPoint: Vec3Tuple;
  readonly worldNormal: Vec3Tuple;
  readonly distance: number;
  readonly cleanRatio: number;
}

export interface NearbyInteraction {
  readonly kind: KitchenPoiKind;
  readonly label: string;
  readonly distance: number;
}

export interface WorldFrameSnapshot {
  readonly playerPosition: Vec3Tuple;
  readonly playerYawRad: number;
  readonly cameraYawRad: number;
  readonly cameraPitchRad: number;
  readonly aimHit: WashAimHit | null;
  readonly nearbyInteraction: NearbyInteraction | null;
  readonly rendered: boolean;
}

export interface WorldUpdateContext {
  /** Multiplier for spray fan width (e.g. 1.15 during Proper Cuppa buff). */
  readonly fanWidthScale?: number;
  /** True when Proper Cuppa buff is active (adds golden steam & spray sparkle). */
  readonly properCuppaActive?: boolean;
  /** Optional override for whether the water jet visually fires this frame. */
  readonly waterJetActive?: boolean;
}

export type SavedHalfWashedInput =
  | HalfWashedMaskSnapshot
  | { readonly surfaceId: string; readonly bytes: Uint8Array };

export interface Stage1WorldOptions {
  /** Optional surface definitions from `src/data/kitchen.ts` to keep IDs & tiers synced. */
  readonly surfaceOverrides?: readonly KitchenSurfaceConfigOverride[];
  readonly initialSettings?: Partial<Pick<PlayerSettings, 'frameRatePreference' | 'reducedMotion' | 'autoAimSpray'>>;
}

/**
 * Clean typed facade exposed to `src/gameplay/stage1Controller.ts` so gameplay,
 * input, audio, and UI drive the 3D Farmhouse Kitchen cleanly without touching
 * Three.js internals.
 */
export interface Stage1WorldController {
  /** Compiles all shaders & runs a warm frame so gameplay begins with zero hitch. */
  preWarm(onProgress?: (fraction: number, label: string) => void): Promise<void>;
  /** Advances Maren, camera, raycast aim, characters, particles, washable masks & renders. */
  update(dtSec: number, input: FrameInputState, context?: WorldUpdateContext): WorldFrameSnapshot;
  /** Raycasts screen NDC [-1..1] against washable props within range (for 1-finger touch-to-wash!). */
  pickWashableAtNdc?(ndcX: number, ndcY: number): WashAimHit | null;

  // --- Washable Surface Operations ---
  stampSurface(
    surfaceId: string,
    u: number,
    v: number,
    radiusUv: number,
    strength: number,
    worldPoint?: Vec3Tuple,
    worldNormal?: Vec3Tuple,
  ): WashStampDelta | null;
  snapSurfaceSpotless(surfaceId: string, withCelebration?: boolean): void;
  resetAllSurfacesDirty(): void;
  getSurfaceCleanRatio(surfaceId: string): number;
  getSurfaceDisplayName(surfaceId: string): string;
  getSurfaceIds(): readonly string[];
  getSurfaceWorldCenter(surfaceId: string): Vec3Tuple | null;
  exportSurfaceMaskBytes(surfaceId: string): Uint8Array | null;
  exportHalfWashedSnapshot(surfaceId: string): HalfWashedMaskSnapshot | null;
  importSurfaceMaskBytes(surfaceId: string, bytes: Uint8Array): number;
  applySavedMasks(
    cleanedSurfaceIds: readonly string[],
    halfWashedMasks: readonly SavedHalfWashedInput[],
  ): void;
  /** Hydrates player pose, tea tray state, and every surface mask from a SaveData record. */
  applySaveData(save: SaveData): void;
  /** Hydrates player pose, tea tray state, Proper Cuppa visuals, and every surface mask from a live GameState. */
  syncFromGameState(gameState: GameState): void;

  // --- Characters, Pip's Ping & Tea-Cup Swap Ritual ---
  setPlayerTransform(position: Vec3Tuple, yawRad: number): void;
  triggerPipPing(surfaceId: string | null, uvOverride?: { readonly u: number; readonly v: number }): boolean;
  setTeaTrayState(wrongCupServed: boolean): void;
  playTeaSwapAnimation(): void;
  setProperCuppaActive(active: boolean): void;
  triggerBramReaction(mood: 'wave' | 'laugh' | 'talk'): void;
  triggerMarenCelebration(): void;

  // --- Settings, Viewport & Telemetry ---
  applySettings(
    settings: Partial<Pick<PlayerSettings, 'frameRatePreference' | 'reducedMotion' | 'autoAimSpray'>>,
  ): void;
  resize(width: number, height: number): void;
  projectWorldToScreen(pos: Vec3Tuple): { readonly x: number; readonly y: number; readonly visible: boolean };
  getPerfStats(): RendererPerfStats;
  getCanvas(): HTMLCanvasElement;
  getWebGLMode(): WebGLMode;
  dispose(): void;
}

const MAREN_MOVE_SPEED = 2.65;
const MAREN_COLLISION_RADIUS = 0.36;
const MAX_WASH_RANGE = 5.6;
const CAMERA_DEFAULT_PITCH = 0.34; // ~19.5 deg cosy framing showing Belfast Sink, Window & Tea Table cleanly!
const CAMERA_MIN_PITCH = 0.14;
const CAMERA_MAX_PITCH = 0.92;
const CAMERA_BASE_DIST = 4.35;

/**
 * Mounts the complete Stage 1 Bramblewick 3D Farmhouse Kitchen world into `container`.
 */
export function mountStage1World(
  container: HTMLElement,
  options: Stage1WorldOptions = {},
): Stage1WorldController {
  let reducedMotion = options.initialSettings?.reducedMotion ?? false;
  let autoAimSpray = options.initialSettings?.autoAimSpray ?? true;
  let properCuppaActive = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#FFF4DC');
  scene.fog = new THREE.FogExp2('#FCEFD6', 0.018);

  const camera = new THREE.PerspectiveCamera(44, 1194 / 834, 0.1, 45);

  const textures = createKitchenTextureLibrary();
  const kitchen = buildFarmhouseKitchenScene(textures, options.surfaceOverrides);
  scene.add(kitchen.root);

  const lighting = createKitchenLightingRig();
  scene.add(lighting.group);

  const particles: KitchenParticleSystem = createKitchenParticleSystem(textures);
  scene.add(particles.group);

  const maren = createMarenCharacter(textures);
  maren.root.position.copy(kitchen.marenSpawn);
  maren.root.rotation.y = kitchen.marenSpawnYaw;
  scene.add(maren.root);

  const bram = createBramCharacter(textures);
  bram.root.position.copy(kitchen.bramAnchor);
  bram.root.rotation.y = kitchen.bramYaw;
  scene.add(bram.root);

  const pip = createPipCharacter(textures);
  pip.root.position.set(kitchen.marenSpawn.x - 1.05, 0, kitchen.marenSpawn.z + 0.55);
  scene.add(pip.root);

  const renderer = new BramblewickRenderer(container, {
    frameRatePreference: options.initialSettings?.frameRatePreference ?? 'auto_120',
    onContextRestored: () => {
      kitchen.reuploadAllMasksToGpu();
    },
  });

  const unsubResize = renderer.onResize(() => {
    renderer.applyResponsiveCamera(camera, 44);
  });

  // Camera & player state
  let playerYaw = kitchen.marenSpawnYaw;
  let cameraYaw = 0.0; // Behind Maren (+Z looking toward -Z north kitchen!)
  let cameraPitch = CAMERA_DEFAULT_PITCH;
  let washZoomBlend = 0;

  // Pip's Ping active highlight timer
  let pingSurfaceId: string | null = null;
  let pingRemainingSec = 0;

  // Preallocated scratch vectors/raycaster (ZERO per-frame garbage!)
  const raycaster = new THREE.Raycaster();
  raycaster.far = MAX_WASH_RANGE + 5.5;
  const _ndc = new THREE.Vector2();
  const _camTarget = new THREE.Vector3();
  const _camDesired = new THREE.Vector3();
  const _camCurrent = new THREE.Vector3(0, 2.8, 5.4);
  const _nozzlePos = new THREE.Vector3();
  const _aimWorld = new THREE.Vector3();
  const _hitNormal = new THREE.Vector3(0, 1, 0);
  const _forward = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _moveVec = new THREE.Vector3();
  const _herSteam = new THREE.Vector3();
  const _hisSteam = new THREE.Vector3();
  const _tmpVec = new THREE.Vector3();
  const _tmpNormalMat = new THREE.Matrix3();
  const _projVec = new THREE.Vector3();
  const _rayHits: THREE.Intersection[] = [];

  // Initialize camera immediately to cosy framing behind Maren
  updateCameraImmediate();

  function updateCameraImmediate(): void {
    const px = maren.root.position.x;
    const pz = maren.root.position.z;
    _camTarget.set(px, 1.08, pz);
    const dist = CAMERA_BASE_DIST;
    const horiz = Math.cos(cameraPitch) * dist;
    _camCurrent.set(
      px + Math.sin(cameraYaw) * horiz,
      1.08 + Math.sin(cameraPitch) * dist,
      pz + Math.cos(cameraYaw) * horiz,
    );
    clampCameraInsideKitchen(_camCurrent);
    camera.position.copy(_camCurrent);
    camera.lookAt(_camTarget);
  }

  function clampCameraInsideKitchen(pos: THREE.Vector3): void {
    // Keep camera smoothly inside North/West/East plaster walls while allowing open South diorama view!
    pos.x = Math.max(-4.05, Math.min(4.05, pos.x));
    pos.z = Math.max(-3.18, Math.min(5.8, pos.z));
    pos.y = Math.max(0.85, Math.min(3.35, pos.y));
  }

  function resolvePlayerCollisions(pos: THREE.Vector3, obstacles: readonly KitchenObstacleBox[]): void {
    const b = kitchen.roomBounds;
    pos.x = Math.max(b.minX, Math.min(b.maxX, pos.x));
    pos.z = Math.max(b.minZ, Math.min(b.maxZ, pos.z));

    for (let i = 0; i < obstacles.length; i += 1) {
      const box = obstacles[i];
      const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < MAREN_COLLISION_RADIUS * MAREN_COLLISION_RADIUS) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = MAREN_COLLISION_RADIUS - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Inside box: push out along shallowest axis
          const dMinX = Math.abs(pos.x - box.minX);
          const dMaxX = Math.abs(box.maxX - pos.x);
          const dMinZ = Math.abs(pos.z - box.minZ);
          const dMaxZ = Math.abs(box.maxZ - pos.z);
          const minD = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
          if (minD === dMinX) pos.x = box.minX - MAREN_COLLISION_RADIUS;
          else if (minD === dMaxX) pos.x = box.maxX + MAREN_COLLISION_RADIUS;
          else if (minD === dMinZ) pos.z = box.minZ - MAREN_COLLISION_RADIUS;
          else pos.z = box.maxZ + MAREN_COLLISION_RADIUS;
        }
      }
    }

    // Re-clamp outer room walls after pushout
    pos.x = Math.max(b.minX, Math.min(b.maxX, pos.x));
    pos.z = Math.max(b.minZ, Math.min(b.maxZ, pos.z));
  }

  function buildHitResult(chosen: THREE.Intersection): WashAimHit | null {
    const surfaceId = chosen.object.userData.surfaceId as string | undefined;
    if (!surfaceId) return null;
    const entry = kitchen.surfaces.get(surfaceId);
    if (!entry) return null;

    const washUv = chosen.uv1 ?? chosen.uv;
    if (!washUv) return null;

    if (chosen.face) {
      _tmpNormalMat.getNormalMatrix(chosen.object.matrixWorld);
      _hitNormal.copy(chosen.face.normal).applyMatrix3(_tmpNormalMat).normalize();
    } else {
      _hitNormal.set(0, 1, 0);
    }

    return {
      surfaceId,
      displayName: entry.displayName,
      material: entry.materialSound,
      u: washUv.x,
      v: washUv.y,
      worldPoint: { x: chosen.point.x, y: chosen.point.y, z: chosen.point.z },
      worldNormal: { x: _hitNormal.x, y: _hitNormal.y, z: _hitNormal.z },
      distance: chosen.point.distanceTo(maren.root.position),
      cleanRatio: entry.handle.getCleanRatio(),
    };
  }

  function raycastAtNdc(ndcX: number, ndcY: number): THREE.Intersection | null {
    _rayHits.length = 0;
    _ndc.set(Math.max(-1, Math.min(1, ndcX)), Math.max(-1, Math.min(1, ndcY)));
    raycaster.setFromCamera(_ndc, camera);
    raycaster.intersectObjects(kitchen.washableMeshes, false, _rayHits);

    const marenPos = maren.root.position;
    for (let i = 0; i < _rayHits.length; i += 1) {
      const hit = _rayHits[i];
      if (hit.point.distanceTo(marenPos) <= MAX_WASH_RANGE) {
        return hit;
      }
    }
    return null;
  }

  function pickWashTarget(input: FrameInputState): WashAimHit | null {
    const marenPos = maren.root.position;
    let chosen: THREE.Intersection | null = null;

    if (input.directAimActive) {
      // Apple Pencil or direct 1-finger touch-wash: raycast through exact screen NDC!
      chosen = raycastAtNdc(input.aimNdcX, input.aimNdcY);
    } else if (cameraPitch > 0.65) {
      // Player tilted camera steeply downward -> wash the terracotta floor right in front!
      chosen = raycastAtNdc(0, -0.05);
    } else {
      // Button-hold Spray: prefer forward eye/counter-level props (Belfast Sink, Stove, Tea Table!)
      // ahead of kitchen:floor_tiles unless no counter-level prop is in view!
      const eyeRayA = raycastAtNdc(0, 0.14);
      const eyeRayB = raycastAtNdc(0, 0.04);
      const eyeRayC = raycastAtNdc(0, 0.24);
      if (eyeRayA && eyeRayA.object.userData.surfaceId !== 'kitchen:floor_tiles') {
        chosen = eyeRayA;
      } else if (eyeRayB && eyeRayB.object.userData.surfaceId !== 'kitchen:floor_tiles') {
        chosen = eyeRayB;
      } else if (eyeRayC && eyeRayC.object.userData.surfaceId !== 'kitchen:floor_tiles') {
        chosen = eyeRayC;
      } else {
        chosen = eyeRayB ?? eyeRayA;
      }
    }

    // Gentle magnetic auto-aim assist: when spraying without direct Pencil/touch point,
    // if center ray missed, hit only the floor while a dirty counter-level prop is directly
    // ahead, or landed on an already-spotless surface, nudge softly onto the nearest dirty prop!
    const lookingSteeplyDown = cameraPitch > 0.65;
    const hitFloorOnly = chosen?.object.userData.surfaceId === 'kitchen:floor_tiles';
    if (
      autoAimSpray &&
      !input.directAimActive &&
      (!chosen || getHitCleanRatio(chosen) >= 0.995 || (hitFloorOnly && !lookingSteeplyDown))
    ) {
      let bestScore = Infinity;
      let bestSurfaceId: string | null = null;
      _forward.set(Math.sin(playerYaw), 0, Math.cos(playerYaw));

      for (const entry of kitchen.surfaces.values()) {
        if (entry.handle.getCleanRatio() >= 0.995) continue;
        if (!lookingSteeplyDown && hitFloorOnly && entry.surfaceId === 'kitchen:floor_tiles') continue;
        if (!kitchen.findDirtyWorldPoint(entry.surfaceId, _tmpVec)) continue;
        const dist = _tmpVec.distanceTo(marenPos);
        if (dist > MAX_WASH_RANGE * 0.9) continue;
        const toTargetX = _tmpVec.x - marenPos.x;
        const toTargetZ = _tmpVec.z - marenPos.z;
        const flatLen = Math.max(0.001, Math.hypot(toTargetX, toTargetZ));
        const dot = (toTargetX * _forward.x + toTargetZ * _forward.z) / flatLen;
        if (dot < 0.35) continue;
        const floorPenalty = entry.surfaceId === 'kitchen:floor_tiles' ? 1.8 : 1.0;
        const score = dist * (1.35 - dot * 0.5) * floorPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestSurfaceId = entry.surfaceId;
        }
      }

      if (bestSurfaceId && kitchen.findDirtyWorldPoint(bestSurfaceId, _tmpVec)) {
        maren.getNozzleTipWorldPosition(_nozzlePos);
        _moveVec.subVectors(_tmpVec, _nozzlePos).normalize();
        raycaster.set(_nozzlePos, _moveVec);
        _rayHits.length = 0;
        const targetEntry = kitchen.surfaces.get(bestSurfaceId);
        if (targetEntry) {
          raycaster.intersectObject(targetEntry.mesh, false, _rayHits);
          if (_rayHits.length > 0 && _rayHits[0].point.distanceTo(marenPos) <= MAX_WASH_RANGE) {
            chosen = _rayHits[0];
          }
        }
      }
    }

    if (!chosen) return null;
    return buildHitResult(chosen);
  }

  function getHitCleanRatio(hit: THREE.Intersection): number {
    const id = hit.object.userData.surfaceId as string | undefined;
    if (!id) return 1;
    return kitchen.surfaces.get(id)?.handle.getCleanRatio() ?? 1;
  }

  function findNearbyInteraction(): NearbyInteraction | null {
    const marenPos = maren.root.position;
    let closest: NearbyInteraction | null = null;
    for (let i = 0; i < kitchen.pois.length; i += 1) {
      const poi = kitchen.pois[i];
      const dx = marenPos.x - poi.position.x;
      const dz = marenPos.z - poi.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= poi.radius && (!closest || dist < closest.distance)) {
        closest = { kind: poi.kind, label: poi.label, distance: dist };
      }
    }
    return closest;
  }

  let sudsEmitCooldown = 0;
  let disposed = false;

  const controller: Stage1WorldController = {
    async preWarm(onProgress): Promise<void> {
      onProgress?.(0.25, 'Warming up the kettle...');
      await Promise.resolve();
      renderer.applyResponsiveCamera(camera, 44);
      updateCameraImmediate();
      lighting.focusShadowsOn(maren.root.position.x, maren.root.position.z);
      onProgress?.(0.65, 'Polishing the copper nozzle...');
      renderer.preWarmShaders(scene, camera);
      onProgress?.(1.0, 'Kitchen ready!');
    },

    update(dtSec: number, input: FrameInputState, context?: WorldUpdateContext): WorldFrameSnapshot {
      const dt = Math.min(Math.max(dtSec, 0.0001), 0.05);
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

      // 1. Update camera orbit angles from look input
      cameraYaw -= input.lookDeltaX;
      cameraPitch = Math.max(CAMERA_MIN_PITCH, Math.min(CAMERA_MAX_PITCH, cameraPitch + input.lookDeltaY));

      // 2. Move Maren smoothly in camera-relative XZ plane
      const moveMag = Math.min(1, Math.hypot(input.moveX, input.moveY));
      if (moveMag > 0.01) {
        // Camera forward on XZ is (-sin(cameraYaw), -cos(cameraYaw)); right is (cos(cameraYaw), -sin(cameraYaw))
        const camSin = Math.sin(cameraYaw);
        const camCos = Math.cos(cameraYaw);
        _forward.set(-camSin, 0, -camCos);
        _right.set(camCos, 0, -camSin);

        // Input convention: moveY > 0 is forward (up on stick / W key)
        _moveVec
          .set(0, 0, 0)
          .addScaledVector(_right, input.moveX)
          .addScaledVector(_forward, input.moveY);
        const len = _moveVec.length();
        if (len > 1) _moveVec.divideScalar(len);

        maren.root.position.addScaledVector(_moveVec, MAREN_MOVE_SPEED * dt);
        resolvePlayerCollisions(maren.root.position, kitchen.obstacles);

        const moveYaw = Math.atan2(_moveVec.x, _moveVec.z);
        playerYaw = lerpAngle(playerYaw, moveYaw, Math.min(1, dt * 11));
      }

      // 3. Smooth damped third-person camera with gentle precision wash zoom
      const targetZoom = input.spraying ? 1 : 0;
      washZoomBlend += (targetZoom - washZoomBlend) * Math.min(1, dt * 6.5);
      const zoomDist = CAMERA_BASE_DIST * (1 - washZoomBlend * (reducedMotion ? 0.02 : 0.08));

      _camTarget.set(maren.root.position.x, 1.08, maren.root.position.z);
      const horiz = Math.cos(cameraPitch) * zoomDist;
      _camDesired.set(
        maren.root.position.x + Math.sin(cameraYaw) * horiz,
        1.08 + Math.sin(cameraPitch) * zoomDist,
        maren.root.position.z + Math.cos(cameraYaw) * horiz,
      );
      clampCameraInsideKitchen(_camDesired);
      _camCurrent.lerp(_camDesired, Math.min(1, dt * 10));
      camera.position.copy(_camCurrent);
      camera.lookAt(_camTarget);

      // 4. Raycast washable surfaces for aim targeting
      const aimHit = pickWashTarget(input);

      // When actively spraying a surface, gently turn Maren toward the splash point!
      if (input.spraying && aimHit) {
        const aimYaw = Math.atan2(
          aimHit.worldPoint.x - maren.root.position.x,
          aimHit.worldPoint.z - maren.root.position.z,
        );
        playerYaw = lerpAngle(playerYaw, aimYaw, Math.min(1, dt * 10));
      }
      maren.root.rotation.y = playerYaw;

      // 5. Update characters (Maren, Bram, Pip)
      const aimWorldOrNull = aimHit
        ? _aimWorld.set(aimHit.worldPoint.x, aimHit.worldPoint.y, aimHit.worldPoint.z)
        : null;
      maren.update(dt, moveMag, input.spraying, aimWorldOrNull, reducedMotion);
      bram.update(dt, maren.root.position, reducedMotion);
      pip.update(dt, maren.root.position, playerYaw, reducedMotion, (pos) => {
        particles.emitPipFirefly(pos);
      });

      // 6. Update Pip's Ping golden highlight pulse on shader
      if (pingRemainingSec > 0 && pingSurfaceId) {
        pingRemainingSec = Math.max(0, pingRemainingSec - dt);
        const entry = kitchen.surfaces.get(pingSurfaceId);
        if (entry) {
          const fadeOut = pingRemainingSec < 0.7 ? pingRemainingSec / 0.7 : 1.0;
          entry.handle.setPingPulse(fadeOut);
        }
        if (pingRemainingSec <= 0) {
          pingSurfaceId = null;
        }
      }

      // 7. Update kitchen props, wetness drying & tea swap animation
      kitchen.update(dt, reducedMotion);

      // 8. Update curved water jet stream, tea steam wisps & Sunday Roast puffs
      maren.getNozzleTipWorldPosition(_nozzlePos);
      const jetActive = context?.waterJetActive ?? input.spraying;
      const fanWidth =
        (context?.fanWidthScale ?? (properCuppaActive ? 1.15 : 1.0)) *
        (input.mode === 'pencil' ? 0.75 + input.penPressure * 0.5 : 1.0);

      if (jetActive) {
        if (aimHit) {
          _aimWorld.set(aimHit.worldPoint.x, aimHit.worldPoint.y, aimHit.worldPoint.z);
          _hitNormal.set(aimHit.worldNormal.x, aimHit.worldNormal.y, aimHit.worldNormal.z);
        } else {
          // Graceful forward water arc when spraying open air
          _aimWorld
            .set(Math.sin(playerYaw), -0.18, Math.cos(playerYaw))
            .normalize()
            .multiplyScalar(2.8)
            .add(_nozzlePos);
          _hitNormal.set(0, 1, 0);
        }
      }

      particles.updateWaterJet(
        {
          active: jetActive,
          nozzlePos: _nozzlePos,
          targetPos: _aimWorld,
          hitNormal: _hitNormal,
          hasHit: Boolean(aimHit),
          fanWidthScale: fanWidth,
          properCuppa: context?.properCuppaActive ?? properCuppaActive,
        },
        dt,
      );

      kitchen.teaTray.getMugSteamAnchors(_herSteam, _hisSteam);
      particles.setTeaMugAnchors(_herSteam, _hisSteam);
      const roastEntry = kitchen.surfaces.get('kitchen:roast_machine');
      const roastCalmed = roastEntry ? roastEntry.handle.getCleanRatio() >= 0.96 : false;
      particles.setRoastChimneyAnchor(kitchen.roastChimneyTop, roastCalmed);
      particles.update(dt);

      if (sudsEmitCooldown > 0) {
        sudsEmitCooldown -= dt;
      }

      // 9. Snap directional shadow box smoothly to texel increments around Maren & render!
      lighting.focusShadowsOn(maren.root.position.x, maren.root.position.z);
      const rendered = renderer.renderFrame(scene, camera, dt, nowMs);

      return {
        playerPosition: {
          x: maren.root.position.x,
          y: maren.root.position.y,
          z: maren.root.position.z,
        },
        playerYawRad: playerYaw,
        cameraYawRad: cameraYaw,
        cameraPitchRad: cameraPitch,
        aimHit,
        nearbyInteraction: findNearbyInteraction(),
        rendered,
      };
    },

    pickWashableAtNdc(ndcX: number, ndcY: number): WashAimHit | null {
      camera.updateMatrixWorld();
      const hit = raycastAtNdc(ndcX, ndcY);
      return hit ? buildHitResult(hit) : null;
    },

    stampSurface(surfaceId, u, v, radiusUv, strength, worldPoint, worldNormal) {
      const entry = kitchen.surfaces.get(surfaceId);
      if (!entry) return null;
      const delta = entry.handle.stampUv(u, v, radiusUv, strength);
      if (delta.pixelsChanged > 0 && worldPoint && sudsEmitCooldown <= 0) {
        _tmpVec.set(worldPoint.x, worldPoint.y, worldPoint.z);
        if (worldNormal) {
          _hitNormal.set(worldNormal.x, worldNormal.y, worldNormal.z);
        } else {
          _hitNormal.set(0, 1, 0);
        }
        particles.emitSudsPuff(_tmpVec, _hitNormal, 2);
        sudsEmitCooldown = 0.065;
      }
      return delta;
    },

    snapSurfaceSpotless(surfaceId, withCelebration = true): void {
      const entry = kitchen.surfaces.get(surfaceId);
      if (!entry) return;
      entry.handle.snapSpotless(withCelebration);
      if (pingSurfaceId === surfaceId) {
        pingSurfaceId = null;
        pingRemainingSec = 0;
      }
      if (withCelebration) {
        kitchen.triggerSurfaceBounce(surfaceId);
        particles.emitSpotlessBurst(entry.worldCenter, entry.celebrationRadius);
        maren.triggerCelebration();
      }
    },

    resetAllSurfacesDirty(): void {
      for (const entry of kitchen.surfaces.values()) {
        entry.handle.resetDirty();
      }
      pingSurfaceId = null;
      pingRemainingSec = 0;
    },

    getSurfaceCleanRatio(surfaceId: string): number {
      return kitchen.surfaces.get(surfaceId)?.handle.getCleanRatio() ?? 0;
    },

    getSurfaceDisplayName(surfaceId: string): string {
      return kitchen.surfaces.get(surfaceId)?.displayName ?? surfaceId;
    },

    getSurfaceIds(): readonly string[] {
      return Array.from(kitchen.surfaces.keys());
    },

    getSurfaceWorldCenter(surfaceId: string): Vec3Tuple | null {
      const entry = kitchen.surfaces.get(surfaceId);
      if (!entry) return null;
      return {
        x: entry.worldCenter.x,
        y: entry.worldCenter.y,
        z: entry.worldCenter.z,
      };
    },

    exportSurfaceMaskBytes(surfaceId: string): Uint8Array | null {
      return kitchen.surfaces.get(surfaceId)?.handle.exportMaskBytes() ?? null;
    },

    exportHalfWashedSnapshot(surfaceId: string): HalfWashedMaskSnapshot | null {
      return kitchen.surfaces.get(surfaceId)?.handle.exportHalfWashedSnapshot() ?? null;
    },

    importSurfaceMaskBytes(surfaceId: string, bytes: Uint8Array): number {
      const entry = kitchen.surfaces.get(surfaceId);
      if (!entry) return 0;
      return entry.handle.importMaskBytes(bytes);
    },

    applySavedMasks(cleanedSurfaceIds, halfWashedMasks): void {
      const cleanedSet = new Set(cleanedSurfaceIds);
      const halfMap = new Map<string, Uint8Array>();
      for (const item of halfWashedMasks) {
        if ('encodedMask' in item) {
          halfMap.set(item.surfaceId, decodeHalfWashedMask(item));
        } else {
          halfMap.set(item.surfaceId, item.bytes);
        }
      }
      for (const entry of kitchen.surfaces.values()) {
        if (cleanedSet.has(entry.surfaceId)) {
          entry.handle.snapSpotless(false);
        } else {
          const savedBytes = halfMap.get(entry.surfaceId);
          if (savedBytes) {
            entry.handle.importMaskBytes(savedBytes);
          } else {
            entry.handle.resetDirty();
          }
        }
      }
    },

    applySaveData(save: SaveData): void {
      controller.applySavedMasks(save.cleanedSurfaceIds, save.halfWashedMasks);
      controller.setTeaTrayState(save.teaRitual.wrongCupServed);
      const hasCuppa = save.activeBuffs.some((b) => b.kind === 'proper_cuppa' && b.remainingSec > 0);
      controller.setProperCuppaActive(hasCuppa);
      // Restore player pose if inside the kitchen bounds (or use cosy default spawn on fresh saves at 0,0,0)
      const p = save.player.position;
      const isDefaultOrigin = p.x === 0 && p.y === 0 && p.z === 0 && save.player.yawRad === 0;
      if (isDefaultOrigin) {
        controller.setPlayerTransform(
          { x: kitchen.marenSpawn.x, y: kitchen.marenSpawn.y, z: kitchen.marenSpawn.z },
          kitchen.marenSpawnYaw,
        );
      } else {
        controller.setPlayerTransform(p, save.player.yawRad);
      }
    },

    syncFromGameState(gameState: GameState): void {
      const save = gameState.toSaveData();
      controller.applySaveData(save);
    },

    setPlayerTransform(position: Vec3Tuple, yawRad: number): void {
      maren.root.position.set(position.x, position.y, position.z);
      resolvePlayerCollisions(maren.root.position, kitchen.obstacles);
      playerYaw = yawRad;
      maren.root.rotation.y = yawRad;
      updateCameraImmediate();
    },

    triggerPipPing(surfaceId: string | null, uvOverride?: { readonly u: number; readonly v: number }): boolean {
      // Clear any previous ping pulse
      if (pingSurfaceId) {
        kitchen.surfaces.get(pingSurfaceId)?.handle.setPingPulse(0);
      }

      // If no specific surface requested, pick the dirtiest/closest incomplete surface
      let targetId = surfaceId;
      if (!targetId) {
        let bestDist = Infinity;
        for (const entry of kitchen.surfaces.values()) {
          const ratio = entry.handle.getCleanRatio();
          if (ratio >= 0.995) continue;
          const d = entry.worldCenter.distanceTo(maren.root.position);
          if (d < bestDist) {
            bestDist = d;
            targetId = entry.surfaceId;
          }
        }
      }

      if (!targetId) return false;
      const entry = kitchen.surfaces.get(targetId);
      if (!entry || entry.handle.getCleanRatio() >= 0.995) return false;

      pingSurfaceId = targetId;
      pingRemainingSec = 4.2;
      entry.handle.setPingPulse(1.0);

      if (kitchen.findDirtyWorldPoint(targetId, _tmpVec, uvOverride)) {
        pip.pingTarget(_tmpVec);
      } else {
        pip.pingTarget(entry.worldCenter);
      }
      return true;
    },

    setTeaTrayState(wrongCupServed: boolean): void {
      kitchen.teaTray.setWrongCupServed(wrongCupServed);
    },

    playTeaSwapAnimation(): void {
      bram.triggerReaction('laugh');
      kitchen.teaTray.playSwapAnimation((clinkPos) => {
        particles.emitTeaClinkBurst(clinkPos);
      });
    },

    setProperCuppaActive(active: boolean): void {
      properCuppaActive = active;
      particles.setProperCuppaActive(active);
    },

    triggerBramReaction(mood): void {
      bram.triggerReaction(mood);
    },

    triggerMarenCelebration(): void {
      maren.triggerCelebration();
    },

    applySettings(settings): void {
      if (settings.frameRatePreference) {
        renderer.setFrameRatePreference(settings.frameRatePreference);
      }
      if (typeof settings.reducedMotion === 'boolean') {
        reducedMotion = settings.reducedMotion;
        particles.setReducedMotion(reducedMotion);
      }
      if (typeof settings.autoAimSpray === 'boolean') {
        autoAimSpray = settings.autoAimSpray;
      }
    },

    resize(width: number, height: number): void {
      renderer.resize(width, height);
    },

    projectWorldToScreen(pos: Vec3Tuple) {
      const { width, height } = renderer.getSize();
      _projVec.set(pos.x, pos.y, pos.z).project(camera);
      const visible = _projVec.z >= -1 && _projVec.z <= 1;
      return {
        x: (_projVec.x * 0.5 + 0.5) * width,
        y: (-_projVec.y * 0.5 + 0.5) * height,
        visible,
      };
    },

    getPerfStats(): RendererPerfStats {
      return renderer.getPerfStats();
    },

    getCanvas(): HTMLCanvasElement {
      return renderer.canvas;
    },

    getWebGLMode(): WebGLMode {
      return renderer.webglMode;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubResize();
      kitchen.dispose();
      maren.dispose();
      bram.dispose();
      pip.dispose();
      particles.dispose();
      lighting.dispose();
      textures.dispose();
      renderer.dispose();
    },
  };

  return controller;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
