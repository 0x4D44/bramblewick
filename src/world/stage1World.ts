import * as THREE from 'three';
import type { GameState } from '../core/gameState';
import { decodeHalfWashedMask } from '../core/maskCodec';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  FrameInputState,
  GadgetId,
  HalfWashedMaskSnapshot,
  PlayerSettings,
  SaveData,
  ShrineState,
  SurfaceMaterialSound,
  Vec3Tuple,
  ZoneId,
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
import { buildFarmsteadYardScene } from './farmsteadYardScene';
import {
  buildFarmhouseKitchenScene,
  type KitchenObstacleBox,
  type KitchenPoi,
  type KitchenPoiKind,
  type KitchenSurfaceConfigOverride,
  type KitchenSurfaceEntry,
} from './kitchenScene';
import { buildShrineTurningWheelScene } from './shrineTurningWheelScene';

export type WorldZoneId = ZoneId;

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

export interface CreatureAimHit {
  readonly creatureId: CreatureId;
  readonly rescued: boolean;
  readonly washProgress: number;
  readonly worldPoint: Vec3Tuple;
  readonly distance: number;
}

export interface NearbyInteraction {
  readonly kind: KitchenPoiKind;
  readonly label: string;
  readonly distance: number;
  readonly targetId?: string;
}

export interface WorldFrameSnapshot {
  readonly zoneId?: WorldZoneId;
  readonly playerPosition: Vec3Tuple;
  readonly playerYawRad: number;
  readonly cameraYawRad: number;
  readonly cameraPitchRad: number;
  readonly aimHit: WashAimHit | null;
  readonly aimCreature?: CreatureAimHit | null;
  readonly nearbyInteraction: NearbyInteraction | null;
  readonly rendered: boolean;
}

export interface WorldUpdateContext {
  /** Multiplier for spray fan width (e.g. 1.15 during Proper Cuppa, 1.25 during Wide Sweep). */
  readonly fanWidthScale?: number;
  /** Multiplier for Maren's walk speed (e.g. 1.2 during Bubble Boots meal buff). */
  readonly moveSpeedMultiplier?: number;
  /** Active gadget (switches water-jet vs Suds Cannon foam pillows!). */
  readonly equippedGadget?: GadgetId;
  /** True when Proper Cuppa buff is active (adds golden steam & spray sparkle). */
  readonly properCuppaActive?: boolean;
  /** Optional override for whether the water jet visually fires this frame. */
  readonly waterJetActive?: boolean;
}

export type SavedHalfWashedInput =
  | HalfWashedMaskSnapshot
  | { readonly surfaceId: string; readonly bytes: Uint8Array };

export interface Stage1WorldOptions {
  /** Optional surface definitions from `src/data/` to keep IDs & tiers single-sourced. */
  readonly surfaceOverrides?: readonly KitchenSurfaceConfigOverride[];
  readonly initialSettings?: Partial<Pick<PlayerSettings, 'frameRatePreference' | 'reducedMotion' | 'autoAimSpray'>>;
  readonly initialZone?: WorldZoneId;
}

/**
 * Clean typed multi-zone world controller exposed to `src/gameplay/` for Stage 1
 * Kitchen + Stage 2 Farmstead Yard & Shrine of the Turning Wheel.
 * 100% backwards-compatible with Stage 1 callers and tests!
 */
export interface Stage1WorldController {
  /** Compiles ALL zone shaders & renders a warm frame so gameplay & zone hops have zero hitch. */
  preWarm(onProgress?: (fraction: number, label: string) => void): Promise<void>;
  /** Advances Maren, camera, raycast aim, characters, crops, waterwheels, particles & renders. */
  update(dtSec: number, input: FrameInputState, context?: WorldUpdateContext): WorldFrameSnapshot;
  /** Raycasts screen NDC [-1..1] against washable props in the active zone (for 1-finger touch wash!). */
  pickWashableAtNdc?(ndcX: number, ndcY: number): WashAimHit | null;
  /** Raycasts screen NDC [-1..1] against washable creatures (Gravy Puffball -> Barnaby) in active zone. */
  pickCreatureAtNdc?(ndcX: number, ndcY: number): CreatureAimHit | null;

  // --- Multi-Zone Traversal (Stage 2+) ---
  setZone?(zoneId: WorldZoneId, spawnOverride?: { readonly position: Vec3Tuple; readonly yawRad: number }): void;
  getZone?(): WorldZoneId;
  getZoneSurfaceIds?(zoneId: WorldZoneId): readonly string[];
  getAllSurfaceIds?(): readonly string[];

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
  triggerGrimeResistFeedback?(surfaceId: string, worldPoint?: Vec3Tuple): void;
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
  /** Hydrates player pose, active zone, tea tray, farm beds, Barnaby, spruce-ups, shrine & all masks. */
  applySaveData(save: SaveData): void;
  /** Hydrates all world visuals from a live GameState. */
  syncFromGameState(gameState: GameState): void;

  // --- Stage 2 Farming, Gadgets, Barnaby, Spruce-Ups & Shrine Visual Sync ---
  setEquippedGadget?(gadgetId: GadgetId): void;
  setGoldenCharmCount?(count: number): void;
  syncFarmBeds?(beds: readonly FarmBedState[]): void;
  emitCropSplash?(bedId: string): void;
  syncCreature?(creatureId: CreatureId, state: CreatureState): void;
  triggerCreaturePet?(creatureId: CreatureId): void;
  getCreatureWorldPosition?(creatureId: CreatureId): Vec3Tuple | null;
  syncFarmSpruceUps?(unlockedIds: readonly string[]): void;
  setOrchardGateOpen?(open: boolean): void;
  syncShrineState?(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void;
  triggerShrineCelebration?(): void;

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

export type Stage2WorldController = Stage1WorldController;

const MAREN_MOVE_SPEED = 2.65;
const MAREN_COLLISION_RADIUS = 0.36;
const MAX_WASH_RANGE = 5.6;
const CAMERA_MIN_PITCH = 0.14;
const CAMERA_MAX_PITCH = 0.92;

interface ZoneCameraProfile {
  readonly bgHex: string;
  readonly fogHex: string;
  readonly fogDensity: number;
  readonly baseDist: number;
  readonly defaultPitch: number;
  readonly clampMinX: number;
  readonly clampMaxX: number;
  readonly clampMinZ: number;
  readonly clampMaxZ: number;
  readonly clampMaxY: number;
}

const ZONE_PROFILES: Readonly<Record<'kitchen' | 'farmstead_yard' | 'shrine_turning_wheel', ZoneCameraProfile>> = {
  kitchen: {
    bgHex: '#FFF4DC',
    fogHex: '#FCEFD6',
    fogDensity: 0.018,
    baseDist: 4.35,
    defaultPitch: 0.34,
    clampMinX: -4.05,
    clampMaxX: 4.05,
    clampMinZ: -3.18,
    clampMaxZ: 5.8,
    clampMaxY: 3.35,
  },
  farmstead_yard: {
    bgHex: '#CFEBF8',
    fogHex: '#E3F3FA',
    fogDensity: 0.008,
    baseDist: 5.5,
    defaultPitch: 0.44,
    clampMinX: -9.5,
    clampMaxX: 9.5,
    clampMinZ: -2.1, // Strictly south of cottage facade so camera NEVER clips inside cottage wall or roof!
    clampMaxZ: 10.5,
    clampMaxY: 6.2,
  },
  shrine_turning_wheel: {
    bgHex: '#E6F4E2',
    fogHex: '#EDF6EA',
    fogDensity: 0.01,
    baseDist: 5.1,
    defaultPitch: 0.36,
    clampMinX: -5.2,
    clampMaxX: 5.2,
    clampMinZ: -2.6,
    clampMaxZ: 8.6,
    clampMaxY: 4.8,
  },
};

function getZoneProfile(zone: WorldZoneId): ZoneCameraProfile {
  if (zone === 'kitchen') return ZONE_PROFILES.kitchen;
  if (zone === 'shrine_turning_wheel') return ZONE_PROFILES.shrine_turning_wheel;
  return ZONE_PROFILES.farmstead_yard;
}

/**
 * Mounts the complete Bramblewick multi-zone 3D world (Stage 1 Kitchen +
 * Stage 2 Farmstead Yard & Shrine of the Turning Wheel) into `container`.
 */
export function mountStage1World(
  container: HTMLElement,
  options: Stage1WorldOptions = {},
): Stage1WorldController {
  let reducedMotion = options.initialSettings?.reducedMotion ?? false;
  let autoAimSpray = options.initialSettings?.autoAimSpray ?? true;
  let properCuppaActive = false;
  let equippedGadget: GadgetId = 'brass_nozzle';
  let activeZone: WorldZoneId = options.initialZone ?? 'kitchen';

  // Barnaby creature local mirrored state for raycast hit reporting
  let barnabyRescued = false;
  let barnabyWashProgress = 0;

  const scene = new THREE.Scene();
  const initialProfile = getZoneProfile(activeZone);
  const bgColor = new THREE.Color(initialProfile.bgHex);
  const fog = new THREE.FogExp2(initialProfile.fogHex, initialProfile.fogDensity);
  scene.background = bgColor;
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(44, 1194 / 834, 0.1, 65);

  const textures = createKitchenTextureLibrary();
  const kitchen = buildFarmhouseKitchenScene(textures, options.surfaceOverrides);
  const yard = buildFarmsteadYardScene(textures, options.surfaceOverrides);
  const shrine = buildShrineTurningWheelScene(textures, options.surfaceOverrides);

  scene.add(kitchen.root, yard.root, shrine.root);

  const lighting = createKitchenLightingRig();
  scene.add(lighting.group);

  const particles: KitchenParticleSystem = createKitchenParticleSystem(textures);
  scene.add(particles.group);

  const maren = createMarenCharacter(textures);
  maren.root.position.copy(kitchen.marenSpawn);
  maren.root.rotation.y = kitchen.marenSpawnYaw;
  scene.add(maren.root);

  // Indoor Bram lives inside kitchen.root so toggling kitchen visibility cleanly switches indoor/outdoor Bram!
  const bram = createBramCharacter(textures);
  bram.root.position.copy(kitchen.bramAnchor);
  bram.root.rotation.y = kitchen.bramYaw;
  kitchen.root.add(bram.root);

  const pip = createPipCharacter(textures);
  pip.root.position.set(kitchen.marenSpawn.x - 1.05, 0, kitchen.marenSpawn.z + 0.55);
  scene.add(pip.root);

  // Unified lookup map across ALL 24 surfaces (Kitchen + Farmstead Yard + Shrine 1)
  const allSurfaces = new Map<string, KitchenSurfaceEntry>();
  const surfaceZoneOwner = new Map<string, WorldZoneId>();
  for (const [id, entry] of kitchen.surfaces) {
    allSurfaces.set(id, entry);
    surfaceZoneOwner.set(id, 'kitchen');
  }
  for (const [id, entry] of yard.surfaces) {
    allSurfaces.set(id, entry);
    surfaceZoneOwner.set(id, 'farmstead_yard');
  }
  for (const [id, entry] of shrine.surfaces) {
    allSurfaces.set(id, entry);
    surfaceZoneOwner.set(id, 'shrine_turning_wheel');
  }

  const renderer = new BramblewickRenderer(container, {
    frameRatePreference: options.initialSettings?.frameRatePreference ?? 'auto_120',
    onContextRestored: () => {
      kitchen.reuploadAllMasksToGpu();
      yard.reuploadAllMasksToGpu();
      shrine.reuploadAllMasksToGpu();
    },
  });

  const unsubResize = renderer.onResize(() => {
    renderer.applyResponsiveCamera(camera, 44);
  });

  // Camera & player state
  let playerYaw = kitchen.marenSpawnYaw;
  let cameraYaw = 0.0;
  let cameraPitch = initialProfile.defaultPitch;
  let washZoomBlend = 0;

  // Pip's Ping active highlight timer
  let pingSurfaceId: string | null = null;
  let pingRemainingSec = 0;

  // Preallocated scratch objects (ZERO per-frame GC!)
  const raycaster = new THREE.Raycaster();
  raycaster.far = MAX_WASH_RANGE + 8.0;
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
  const _creatureRayTargets: THREE.Object3D[] = [yard.barnaby.hitMesh];

  function applyZoneVisibilityAndAtmosphere(zone: WorldZoneId): void {
    kitchen.root.visible = zone === 'kitchen';
    yard.root.visible = zone === 'farmstead_yard';
    shrine.root.visible = zone === 'shrine_turning_wheel';
    particles.setAmbientKitchenEnabled(zone === 'kitchen');
    const profile = getZoneProfile(zone);
    bgColor.set(profile.bgHex);
    fog.color.set(profile.fogHex);
    fog.density = profile.fogDensity;
    lighting.hearthGlow.intensity = zone === 'kitchen' ? 0.85 : 0.0;
  }

  function getActiveZoneData() {
    if (activeZone === 'farmstead_yard') {
      return {
        surfaces: yard.surfaces,
        washableMeshes: yard.washableMeshes,
        obstacles: yard.obstacles,
        roomBounds: yard.roomBounds,
        pois: yard.pois,
      };
    }
    if (activeZone === 'shrine_turning_wheel') {
      return {
        surfaces: shrine.surfaces,
        washableMeshes: shrine.washableMeshes,
        obstacles: shrine.obstacles,
        roomBounds: shrine.roomBounds,
        pois: shrine.pois,
      };
    }
    return {
      surfaces: kitchen.surfaces,
      washableMeshes: kitchen.washableMeshes,
      obstacles: kitchen.obstacles,
      roomBounds: kitchen.roomBounds,
      pois: kitchen.pois,
    };
  }

  applyZoneVisibilityAndAtmosphere(activeZone);
  updateCameraImmediate();

  function updateCameraImmediate(): void {
    const profile = getZoneProfile(activeZone);
    const px = maren.root.position.x;
    const pz = maren.root.position.z;
    _camTarget.set(px, 1.08, pz);
    const dist = profile.baseDist;
    const horiz = Math.cos(cameraPitch) * dist;
    _camCurrent.set(
      px + Math.sin(cameraYaw) * horiz,
      1.08 + Math.sin(cameraPitch) * dist,
      pz + Math.cos(cameraYaw) * horiz,
    );
    clampCameraForZone(_camCurrent);
    camera.position.copy(_camCurrent);
    camera.lookAt(_camTarget);
  }

  function clampCameraForZone(pos: THREE.Vector3): void {
    const p = getZoneProfile(activeZone);
    pos.x = Math.max(p.clampMinX, Math.min(p.clampMaxX, pos.x));
    pos.z = Math.max(p.clampMinZ, Math.min(p.clampMaxZ, pos.z));
    pos.y = Math.max(0.85, Math.min(p.clampMaxY, pos.y));
    // Extra safety: never allow Farmstead Yard camera inside the cottage footprint (x in [-4.5, 4.5], z < -2.1)
    if (activeZone === 'farmstead_yard' && Math.abs(pos.x) < 4.5 && pos.z < -2.1) {
      pos.z = -2.1;
    }
  }

  function resolvePlayerCollisions(
    pos: THREE.Vector3,
    bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
    obstacles: readonly KitchenObstacleBox[],
  ): void {
    pos.x = Math.max(bounds.minX, Math.min(bounds.maxX, pos.x));
    pos.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, pos.z));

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

    pos.x = Math.max(bounds.minX, Math.min(bounds.maxX, pos.x));
    pos.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, pos.z));
  }

  function buildHitResult(chosen: THREE.Intersection): WashAimHit | null {
    const surfaceId = chosen.object.userData.surfaceId as string | undefined;
    if (!surfaceId) return null;
    const entry = allSurfaces.get(surfaceId);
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
    const zData = getActiveZoneData();
    _rayHits.length = 0;
    _ndc.set(Math.max(-1, Math.min(1, ndcX)), Math.max(-1, Math.min(1, ndcY)));
    raycaster.setFromCamera(_ndc, camera);
    raycaster.intersectObjects(zData.washableMeshes, false, _rayHits);

    const marenPos = maren.root.position;
    for (let i = 0; i < _rayHits.length; i += 1) {
      const hit = _rayHits[i];
      if (hit.point.distanceTo(marenPos) <= MAX_WASH_RANGE) {
        return hit;
      }
    }
    return null;
  }

  function raycastCreatureAtNdc(ndcX: number, ndcY: number): CreatureAimHit | null {
    if (activeZone !== 'farmstead_yard') return null;
    _rayHits.length = 0;
    _ndc.set(Math.max(-1, Math.min(1, ndcX)), Math.max(-1, Math.min(1, ndcY)));
    raycaster.setFromCamera(_ndc, camera);
    raycaster.intersectObjects(_creatureRayTargets, false, _rayHits);
    if (_rayHits.length === 0) return null;
    const hit = _rayHits[0];
    const dist = hit.point.distanceTo(maren.root.position);
    if (dist > MAX_WASH_RANGE) return null;
    return {
      creatureId: 'wool_lamb',
      rescued: barnabyRescued,
      washProgress: barnabyWashProgress,
      worldPoint: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      distance: dist,
    };
  }

  function pickCreatureTarget(input: FrameInputState): CreatureAimHit | null {
    if (activeZone !== 'farmstead_yard' || barnabyRescued) return null;
    if (input.directAimActive) {
      return raycastCreatureAtNdc(input.aimNdcX, input.aimNdcY);
    }
    // Check direct reticle or gentle forward assist toward Gravy Puffball
    const centerHit = raycastCreatureAtNdc(0, 0.04) ?? raycastCreatureAtNdc(0, -0.06);
    if (centerHit) return centerHit;

    if (autoAimSpray) {
      yard.barnaby.getWorldPosition(_tmpVec);
      const dist = _tmpVec.distanceTo(maren.root.position);
      if (dist <= MAX_WASH_RANGE * 0.72) {
        _forward.set(Math.sin(playerYaw), 0, Math.cos(playerYaw));
        const dx = _tmpVec.x - maren.root.position.x;
        const dz = _tmpVec.z - maren.root.position.z;
        const flatLen = Math.max(0.001, Math.hypot(dx, dz));
        const dot = (dx * _forward.x + dz * _forward.z) / flatLen;
        if (dot > 0.65) {
          return {
            creatureId: 'wool_lamb',
            rescued: false,
            washProgress: barnabyWashProgress,
            worldPoint: { x: _tmpVec.x, y: _tmpVec.y + 0.42, z: _tmpVec.z },
            distance: dist,
          };
        }
      }
    }
    return null;
  }

  function pickWashTarget(input: FrameInputState): WashAimHit | null {
    const zData = getActiveZoneData();
    const marenPos = maren.root.position;
    let chosen: THREE.Intersection | null = null;

    if (input.directAimActive) {
      chosen = raycastAtNdc(input.aimNdcX, input.aimNdcY);
    } else if (cameraPitch > 0.65) {
      chosen = raycastAtNdc(0, -0.05);
    } else {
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

      for (const entry of zData.surfaces.values()) {
        if (entry.handle.getCleanRatio() >= 0.995) continue;
        if (!lookingSteeplyDown && hitFloorOnly && entry.surfaceId === 'kitchen:floor_tiles') continue;
        if (!findDirtyPointInActiveZone(entry.surfaceId, _tmpVec)) continue;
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

      if (bestSurfaceId && findDirtyPointInActiveZone(bestSurfaceId, _tmpVec)) {
        maren.getNozzleTipWorldPosition(_nozzlePos);
        _moveVec.subVectors(_tmpVec, _nozzlePos).normalize();
        raycaster.set(_nozzlePos, _moveVec);
        _rayHits.length = 0;
        const targetEntry = zData.surfaces.get(bestSurfaceId);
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

  function findDirtyPointInActiveZone(
    surfaceId: string,
    out: THREE.Vector3,
    uvOverride?: { readonly u: number; readonly v: number },
  ): boolean {
    const owner = surfaceZoneOwner.get(surfaceId);
    if (owner === 'kitchen') return kitchen.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'farmstead_yard') return yard.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_turning_wheel') return shrine.findDirtyWorldPoint(surfaceId, out, uvOverride);
    return false;
  }

  function getHitCleanRatio(hit: THREE.Intersection): number {
    const id = hit.object.userData.surfaceId as string | undefined;
    if (!id) return 1;
    return allSurfaces.get(id)?.handle.getCleanRatio() ?? 1;
  }

  function findNearbyInteraction(): NearbyInteraction | null {
    const zData = getActiveZoneData();
    const marenPos = maren.root.position;
    let closest: NearbyInteraction | null = null;

    for (let i = 0; i < zData.pois.length; i += 1) {
      const poi: KitchenPoi = zData.pois[i];
      const dx = marenPos.x - poi.position.x;
      const dz = marenPos.z - poi.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= poi.radius && (closest === null || dist < closest.distance)) {
        closest = {
          kind: poi.kind,
          label: poi.label,
          distance: dist,
          targetId: poi.targetId,
        };
      }
    }

    // Dynamic Barnaby POI inside Farmstead Yard (tracks his live position!)
    if (activeZone === 'farmstead_yard') {
      yard.barnaby.getWorldPosition(_tmpVec);
      const dist = Math.hypot(marenPos.x - _tmpVec.x, marenPos.z - _tmpVec.z);
      if (dist <= 1.85 && (closest === null || dist < closest.distance)) {
        closest = {
          kind: 'creature_barnaby',
          label: barnabyRescued ? 'Pet Barnaby the Woolly Lamb' : 'Wash Gravy Puffball!',
          distance: dist,
          targetId: 'wool_lamb',
        };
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
      // Temporarily show all 3 zones during compile so zero mid-game shader hitches ever occur on zone switch!
      kitchen.root.visible = true;
      yard.root.visible = true;
      shrine.root.visible = true;
      renderer.preWarmShaders(scene, camera);
      applyZoneVisibilityAndAtmosphere(activeZone);
      renderer.renderFrame(scene, camera, 1 / 60, 0);
      onProgress?.(1.0, 'Bramblewick ready!');
    },

    setZone(zoneId: WorldZoneId, spawnOverride?: { readonly position: Vec3Tuple; readonly yawRad: number }): void {
      const prevZone = activeZone;
      activeZone = zoneId;
      applyZoneVisibilityAndAtmosphere(zoneId);
      cameraPitch = getZoneProfile(zoneId).defaultPitch;

      if (spawnOverride) {
        maren.root.position.set(spawnOverride.position.x, spawnOverride.position.y, spawnOverride.position.z);
        playerYaw = spawnOverride.yawRad;
      } else if (zoneId === 'farmstead_yard') {
        if (prevZone === 'shrine_turning_wheel') {
          maren.root.position.copy(yard.spawnFromShrine);
          playerYaw = yard.spawnFromShrineYaw;
        } else {
          maren.root.position.copy(yard.spawnFromKitchen);
          playerYaw = yard.spawnFromKitchenYaw;
        }
      } else if (zoneId === 'shrine_turning_wheel') {
        maren.root.position.copy(shrine.spawnPoint);
        playerYaw = shrine.spawnYaw;
      } else {
        if (prevZone === 'farmstead_yard') {
          maren.root.position.set(3.2, 0, -1.05);
          playerYaw = -Math.PI / 2;
        } else {
          maren.root.position.copy(kitchen.marenSpawn);
          playerYaw = kitchen.marenSpawnYaw;
        }
      }

      const zData = getActiveZoneData();
      resolvePlayerCollisions(maren.root.position, zData.roomBounds, zData.obstacles);
      maren.root.rotation.y = playerYaw;
      // Frame each zone from its unobstructed sunlit side!
      // In Farmstead Yard, open south-garden view (cameraYaw ~ 0.18) showcases cottage, raised beds, Barnaby, duck pond & Orchard Gate
      // without EVER placing the camera inside the north cottage wall or roof!
      if (zoneId === 'farmstead_yard') {
        cameraYaw = prevZone === 'shrine_turning_wheel' ? 0.55 : 0.18;
      } else if (zoneId === 'shrine_turning_wheel') {
        cameraYaw = 0.0;
      } else {
        cameraYaw = prevZone === 'farmstead_yard' ? Math.PI * 0.5 : 0.0;
      }
      pip.root.position.set(maren.root.position.x - 0.9, 0, maren.root.position.z + 0.5);
      updateCameraImmediate();
    },

    getZone(): WorldZoneId {
      return activeZone;
    },

    getZoneSurfaceIds(zoneId: WorldZoneId): readonly string[] {
      if (zoneId === 'farmstead_yard') return Array.from(yard.surfaces.keys());
      if (zoneId === 'shrine_turning_wheel') return Array.from(shrine.surfaces.keys());
      return Array.from(kitchen.surfaces.keys());
    },

    getAllSurfaceIds(): readonly string[] {
      return Array.from(allSurfaces.keys());
    },

    update(dtSec: number, input: FrameInputState, context?: WorldUpdateContext): WorldFrameSnapshot {
      const dt = Math.min(Math.max(dtSec, 0.0001), 0.05);
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const zData = getActiveZoneData();
      const zProfile = getZoneProfile(activeZone);

      if (context?.equippedGadget && context.equippedGadget !== equippedGadget) {
        equippedGadget = context.equippedGadget;
        maren.setEquippedGadget(equippedGadget);
      }

      // 1. Update camera orbit angles
      cameraYaw -= input.lookDeltaX;
      cameraPitch = Math.max(CAMERA_MIN_PITCH, Math.min(CAMERA_MAX_PITCH, cameraPitch + input.lookDeltaY));

      // 2. Move Maren smoothly in camera-relative XZ plane (with Bubble Boots multiplier!)
      const moveMag = Math.min(1, Math.hypot(input.moveX, input.moveY));
      const speedMult = context?.moveSpeedMultiplier ?? 1.0;
      if (moveMag > 0.01) {
        const camSin = Math.sin(cameraYaw);
        const camCos = Math.cos(cameraYaw);
        _forward.set(-camSin, 0, -camCos);
        _right.set(camCos, 0, -camSin);

        _moveVec
          .set(0, 0, 0)
          .addScaledVector(_right, input.moveX)
          .addScaledVector(_forward, input.moveY);
        const len = _moveVec.length();
        if (len > 1) _moveVec.divideScalar(len);

        maren.root.position.addScaledVector(_moveVec, MAREN_MOVE_SPEED * speedMult * dt);
        resolvePlayerCollisions(maren.root.position, zData.roomBounds, zData.obstacles);

        const moveYaw = Math.atan2(_moveVec.x, _moveVec.z);
        playerYaw = lerpAngle(playerYaw, moveYaw, Math.min(1, dt * 11));
      }

      // 3. Smooth damped third-person camera with gentle precision wash zoom
      const targetZoom = input.spraying ? 1 : 0;
      washZoomBlend += (targetZoom - washZoomBlend) * Math.min(1, dt * 6.5);
      const zoomDist = zProfile.baseDist * (1 - washZoomBlend * (reducedMotion ? 0.02 : 0.08));

      _camTarget.set(maren.root.position.x, 1.08, maren.root.position.z);
      const horiz = Math.cos(cameraPitch) * zoomDist;
      _camDesired.set(
        maren.root.position.x + Math.sin(cameraYaw) * horiz,
        1.08 + Math.sin(cameraPitch) * zoomDist,
        maren.root.position.z + Math.cos(cameraYaw) * horiz,
      );
      clampCameraForZone(_camDesired);
      _camCurrent.lerp(_camDesired, Math.min(1, dt * 10));
      camera.position.copy(_camCurrent);
      camera.lookAt(_camTarget);

      // 4. Raycast washable surfaces & unwashed creatures in the active zone!
      const aimCreature = pickCreatureTarget(input);
      const aimHit = pickWashTarget(input);

      // Turn Maren gently toward her active spray target (creature or surface!)
      const activeAimPt = aimCreature?.worldPoint ?? aimHit?.worldPoint ?? null;
      if (input.spraying && activeAimPt) {
        const aimYaw = Math.atan2(
          activeAimPt.x - maren.root.position.x,
          activeAimPt.z - maren.root.position.z,
        );
        playerYaw = lerpAngle(playerYaw, aimYaw, Math.min(1, dt * 10));
      }
      maren.root.rotation.y = playerYaw;

      // 5. Update Maren, Pip, and active zone diorama (Bram / Barnaby / Crops / Waterwheels!)
      const aimWorldOrNull = activeAimPt
        ? _aimWorld.set(activeAimPt.x, activeAimPt.y, activeAimPt.z)
        : null;
      maren.update(dt, moveMag, input.spraying, aimWorldOrNull, reducedMotion);
      pip.update(dt, maren.root.position, playerYaw, reducedMotion, (pos) => {
        particles.emitPipFirefly(pos);
      });

      if (activeZone === 'kitchen') {
        bram.update(dt, maren.root.position, reducedMotion);
        kitchen.update(dt, reducedMotion);
      } else if (activeZone === 'farmstead_yard') {
        yard.update(dt, maren.root.position, reducedMotion, (pos) => {
          particles.emitSpotlessBurst(pos, 0.75);
          particles.emitHeartBurst(pos);
        });
      } else {
        shrine.update(dt, reducedMotion);
      }

      // 6. Update Pip's Ping golden highlight pulse on shader
      if (pingRemainingSec > 0 && pingSurfaceId) {
        pingRemainingSec = Math.max(0, pingRemainingSec - dt);
        const entry = allSurfaces.get(pingSurfaceId);
        if (entry) {
          const fadeOut = pingRemainingSec < 0.7 ? pingRemainingSec / 0.7 : 1.0;
          entry.handle.setPingPulse(fadeOut);
        }
        if (pingRemainingSec <= 0) {
          pingSurfaceId = null;
        }
      }

      // 7. Update curved water-jet / Suds Cannon stream & ambient particles
      maren.getNozzleTipWorldPosition(_nozzlePos);
      const jetActive = context?.waterJetActive ?? input.spraying;
      const fanWidth =
        (context?.fanWidthScale ?? (properCuppaActive ? 1.15 : 1.0)) *
        (input.mode === 'pencil' ? 0.75 + input.penPressure * 0.5 : 1.0);

      if (jetActive) {
        if (aimCreature) {
          _aimWorld.set(aimCreature.worldPoint.x, aimCreature.worldPoint.y, aimCreature.worldPoint.z);
          _hitNormal.set(0, 1, 0);
          if (sudsEmitCooldown <= 0) {
            particles.emitSudsPuff(_aimWorld, _hitNormal, 2);
            sudsEmitCooldown = 0.08;
          }
        } else if (aimHit) {
          _aimWorld.set(aimHit.worldPoint.x, aimHit.worldPoint.y, aimHit.worldPoint.z);
          _hitNormal.set(aimHit.worldNormal.x, aimHit.worldNormal.y, aimHit.worldNormal.z);
        } else {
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
          hasHit: Boolean(aimCreature || aimHit),
          gadgetId: context?.equippedGadget ?? equippedGadget,
          fanWidthScale: fanWidth,
          properCuppa: context?.properCuppaActive ?? properCuppaActive,
        },
        dt,
      );

      if (activeZone === 'kitchen') {
        kitchen.teaTray.getMugSteamAnchors(_herSteam, _hisSteam);
        particles.setTeaMugAnchors(_herSteam, _hisSteam);
        const roastEntry = kitchen.surfaces.get('kitchen:roast_machine');
        const roastCalmed = roastEntry ? roastEntry.handle.getCleanRatio() >= 0.96 : false;
        particles.setRoastChimneyAnchor(kitchen.roastChimneyTop, roastCalmed);
      }
      particles.update(dt);

      if (sudsEmitCooldown > 0) {
        sudsEmitCooldown -= dt;
      }

      // 8. Snap directional shadow box smoothly around Maren & render!
      lighting.focusShadowsOn(maren.root.position.x, maren.root.position.z);
      const rendered = renderer.renderFrame(scene, camera, dt, nowMs);

      return {
        zoneId: activeZone,
        playerPosition: {
          x: maren.root.position.x,
          y: maren.root.position.y,
          z: maren.root.position.z,
        },
        playerYawRad: playerYaw,
        cameraYawRad: cameraYaw,
        cameraPitchRad: cameraPitch,
        aimHit,
        aimCreature,
        nearbyInteraction: findNearbyInteraction(),
        rendered,
      };
    },

    pickWashableAtNdc(ndcX: number, ndcY: number): WashAimHit | null {
      camera.updateMatrixWorld();
      const hit = raycastAtNdc(ndcX, ndcY);
      return hit ? buildHitResult(hit) : null;
    },

    pickCreatureAtNdc(ndcX: number, ndcY: number): CreatureAimHit | null {
      camera.updateMatrixWorld();
      return raycastCreatureAtNdc(ndcX, ndcY);
    },

    stampSurface(surfaceId, u, v, radiusUv, strength, worldPoint, worldNormal) {
      const entry = allSurfaces.get(surfaceId);
      if (!entry) return null;
      const delta = entry.handle.stampUv(u, v, radiusUv, strength);
      if (delta.pixelsChanged > 0 && worldPoint && sudsEmitCooldown <= 0) {
        _tmpVec.set(worldPoint.x, worldPoint.y, worldPoint.z);
        if (worldNormal) {
          _hitNormal.set(worldNormal.x, worldNormal.y, worldNormal.z);
        } else {
          _hitNormal.set(0, 1, 0);
        }
        particles.emitSudsPuff(_tmpVec, _hitNormal, equippedGadget === 'suds_cannon' ? 4 : 2);
        sudsEmitCooldown = 0.065;
      }
      return delta;
    },

    snapSurfaceSpotless(surfaceId, withCelebration = true): void {
      const entry = allSurfaces.get(surfaceId);
      if (!entry) return;
      entry.handle.snapSpotless(withCelebration);
      if (pingSurfaceId === surfaceId) {
        pingSurfaceId = null;
        pingRemainingSec = 0;
      }
      if (surfaceId === 'yard:orchard_gate') {
        yard.setOrchardGateOpen(true);
      }
      if (withCelebration) {
        const owner = surfaceZoneOwner.get(surfaceId);
        if (owner === 'kitchen') kitchen.triggerSurfaceBounce(surfaceId);
        else if (owner === 'farmstead_yard') yard.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_turning_wheel') shrine.triggerSurfaceBounce(surfaceId);
        if (owner === activeZone) {
          particles.emitSpotlessBurst(entry.worldCenter, entry.celebrationRadius);
          maren.triggerCelebration();
        }
      }
    },

    triggerGrimeResistFeedback(surfaceId: string, worldPoint?: Vec3Tuple): void {
      const entry = allSurfaces.get(surfaceId);
      if (!entry) return;
      entry.handle.triggerResistFlash();
      if (worldPoint) {
        _tmpVec.set(worldPoint.x, worldPoint.y, worldPoint.z);
        particles.emitSudsPuff(_tmpVec, _hitNormal.set(0, 1, 0), 1);
      }
    },

    resetAllSurfacesDirty(): void {
      for (const entry of allSurfaces.values()) {
        entry.handle.resetDirty();
      }
      yard.setOrchardGateOpen(false);
      pingSurfaceId = null;
      pingRemainingSec = 0;
    },

    getSurfaceCleanRatio(surfaceId: string): number {
      return allSurfaces.get(surfaceId)?.handle.getCleanRatio() ?? 0;
    },

    getSurfaceDisplayName(surfaceId: string): string {
      return allSurfaces.get(surfaceId)?.displayName ?? surfaceId;
    },

    getSurfaceIds(): readonly string[] {
      return Array.from(getActiveZoneData().surfaces.keys());
    },

    getSurfaceWorldCenter(surfaceId: string): Vec3Tuple | null {
      const entry = allSurfaces.get(surfaceId);
      if (!entry) return null;
      return {
        x: entry.worldCenter.x,
        y: entry.worldCenter.y,
        z: entry.worldCenter.z,
      };
    },

    exportSurfaceMaskBytes(surfaceId: string): Uint8Array | null {
      return allSurfaces.get(surfaceId)?.handle.exportMaskBytes() ?? null;
    },

    exportHalfWashedSnapshot(surfaceId: string): HalfWashedMaskSnapshot | null {
      return allSurfaces.get(surfaceId)?.handle.exportHalfWashedSnapshot() ?? null;
    },

    importSurfaceMaskBytes(surfaceId: string, bytes: Uint8Array): number {
      const entry = allSurfaces.get(surfaceId);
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
      for (const entry of allSurfaces.values()) {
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
      yard.setOrchardGateOpen(cleanedSet.has('yard:orchard_gate'));
    },

    applySaveData(save: SaveData): void {
      controller.applySavedMasks(save.cleanedSurfaceIds, save.halfWashedMasks);
      controller.setTeaTrayState(save.teaRitual.wrongCupServed);
      const hasCuppa = save.activeBuffs.some((b) => b.kind === 'proper_cuppa' && b.remainingSec > 0);
      controller.setProperCuppaActive(hasCuppa);

      // Stage 2 state hydration
      equippedGadget = save.player.equippedGadget;
      maren.setEquippedGadget(equippedGadget);
      maren.setGoldenCharmCount(save.resources.goldenKettleCharms);
      yard.syncFarmBeds(save.farmBeds);
      yard.syncFarmSpruceUps(save.farmSpruceUps);
      yard.setOrchardGateOpen(
        save.unlockedShortcuts.includes('orchard_gate') ||
          save.cleanedSurfaceIds.includes('yard:orchard_gate'),
      );

      const lamb = save.creatures.wool_lamb;
      barnabyRescued = Boolean(lamb?.rescued);
      barnabyWashProgress = lamb?.washProgress ?? 0;
      yard.barnaby.syncState(barnabyWashProgress, barnabyRescued);

      const cleanedSet = new Set(save.cleanedSurfaceIds);
      shrine.syncShrineState(save.shrines.shrine_turning_wheel, cleanedSet);

      // Restore active zone from schema v2 SaveData
      const savedZone = save.player.zoneId;
      if (savedZone === 'kitchen' || savedZone === 'farmstead_yard' || savedZone === 'shrine_turning_wheel') {
        activeZone = savedZone;
        applyZoneVisibilityAndAtmosphere(activeZone);
        cameraPitch = getZoneProfile(activeZone).defaultPitch;
        cameraYaw = activeZone === 'farmstead_yard' ? 0.18 : 0.0;
      }

      const p = save.player.position;
      const isDefaultOrigin = p.x === 0 && p.y === 0 && p.z === 0 && save.player.yawRad === 0;
      if (isDefaultOrigin && activeZone === 'kitchen') {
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

    setEquippedGadget(gadgetId: GadgetId): void {
      equippedGadget = gadgetId;
      maren.setEquippedGadget(gadgetId);
    },

    setGoldenCharmCount(count: number): void {
      maren.setGoldenCharmCount(count);
    },

    syncFarmBeds(beds: readonly FarmBedState[]): void {
      yard.syncFarmBeds(beds);
    },

    emitCropSplash(bedId: string): void {
      const vis = yard.farmBeds.get(bedId);
      if (vis && activeZone === 'farmstead_yard') {
        particles.emitCropSplashBurst(vis.center);
      }
    },

    syncCreature(creatureId: CreatureId, state: CreatureState): void {
      if (creatureId !== 'wool_lamb') return;
      barnabyRescued = state.rescued;
      barnabyWashProgress = state.washProgress;
      yard.barnaby.syncState(state.washProgress, state.rescued);
    },

    triggerCreaturePet(creatureId: CreatureId): void {
      if (creatureId !== 'wool_lamb') return;
      yard.barnaby.triggerPetReaction();
      if (activeZone === 'farmstead_yard') {
        yard.barnaby.getWorldPosition(_tmpVec);
        particles.emitHeartBurst(_tmpVec);
      }
    },

    getCreatureWorldPosition(creatureId: CreatureId): Vec3Tuple | null {
      if (creatureId !== 'wool_lamb') return null;
      yard.barnaby.getWorldPosition(_tmpVec);
      return { x: _tmpVec.x, y: _tmpVec.y, z: _tmpVec.z };
    },

    syncFarmSpruceUps(unlockedIds: readonly string[]): void {
      yard.syncFarmSpruceUps(unlockedIds);
    },

    setOrchardGateOpen(open: boolean): void {
      yard.setOrchardGateOpen(open);
    },

    syncShrineState(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void {
      shrine.syncShrineState(state, new Set(cleanedSurfaceIds));
    },

    triggerShrineCelebration(): void {
      if (activeZone === 'shrine_turning_wheel') {
        particles.emitSpotlessBurst(shrine.charmWorldPos, 1.4);
        maren.triggerCelebration();
      }
    },

    setPlayerTransform(position: Vec3Tuple, yawRad: number): void {
      const zData = getActiveZoneData();
      maren.root.position.set(position.x, position.y, position.z);
      resolvePlayerCollisions(maren.root.position, zData.roomBounds, zData.obstacles);
      playerYaw = yawRad;
      maren.root.rotation.y = yawRad;
      updateCameraImmediate();
    },

    triggerPipPing(surfaceId: string | null, uvOverride?: { readonly u: number; readonly v: number }): boolean {
      if (pingSurfaceId) {
        allSurfaces.get(pingSurfaceId)?.handle.setPingPulse(0);
      }

      const zData = getActiveZoneData();
      let targetId = surfaceId;
      if (!targetId) {
        let bestDist = Infinity;
        for (const entry of zData.surfaces.values()) {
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
      const entry = allSurfaces.get(targetId);
      if (!entry || entry.handle.getCleanRatio() >= 0.995) return false;

      pingSurfaceId = targetId;
      pingRemainingSec = 4.2;
      entry.handle.setPingPulse(1.0);

      if (findDirtyPointInActiveZone(targetId, _tmpVec, uvOverride)) {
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
      yard.outdoorBram.triggerReaction(mood);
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
      yard.dispose();
      shrine.dispose();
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

export const mountBramblewickWorld = mountStage1World;

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}
