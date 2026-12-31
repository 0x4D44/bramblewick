import * as THREE from 'three';
import type { GameState } from '../core/gameState';
import { decodeHalfWashedMask } from '../core/maskCodec';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  FrameInputState,
  GadgetId,
  GadgetTier,
  HalfWashedMaskSnapshot,
  PlayerSettings,
  SaveData,
  ShrineState,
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
import { buildFarmsteadYardScene } from './farmsteadYardScene';
import {
  buildFarmhouseKitchenScene,
  type KitchenObstacleBox,
  type KitchenPoi,
  type KitchenPoiKind,
  type KitchenSurfaceConfigOverride,
  type KitchenSurfaceEntry,
} from './kitchenScene';
import {
  buildMossglassGreenhouseScene,
  GREENHOUSE_CAMERA_PROFILE,
} from './mossglassGreenhouseScene';
import {
  buildPebblecoveHarbourScene,
  HARBOUR_CAMERA_PROFILE,
} from './pebblecoveHarbourScene';
import {
  buildShrineCrackedShellScene,
  SHRINE_CRACKED_SHELL_CAMERA_PROFILE,
} from './shrineCrackedShellScene';
import {
  buildShrineFoamBridgeScene,
  SHRINE_FOAM_BRIDGE_CAMERA_PROFILE,
} from './shrineFoamBridgeScene';
import {
  buildShrineFourWindsScene,
  SHRINE_FOUR_WINDS_CAMERA_PROFILE,
} from './shrineFourWindsScene';
import {
  buildShrineGrandKettleScene,
  SHRINE_GRAND_KETTLE_CAMERA_PROFILE,
} from './shrineGrandKettleScene';
import {
  buildShrineHarbourRooftopsScene,
  SHRINE_HARBOUR_ROOFTOPS_CAMERA_PROFILE,
} from './shrineHarbourRooftopsScene';
import {
  buildShrineLanternGroveScene,
  SHRINE_LANTERN_GROVE_CAMERA_PROFILE,
} from './shrineLanternGroveScene';
import {
  buildShrinePrismArchScene,
  SHRINE_PRISM_ARCH_CAMERA_PROFILE,
} from './shrinePrismArchScene';
import {
  buildShrineSingingBellScene,
  SHRINE_SINGING_BELL_CAMERA_PROFILE,
} from './shrineSingingBellScene';
import {
  buildShrineSteamedGlassScene,
  SHRINE_STEAMED_GLASS_CAMERA_PROFILE,
} from './shrineSteamedGlassScene';
import {
  buildShrineThreeKettlesScene,
  SHRINE_THREE_KETTLES_CAMERA_PROFILE,
} from './shrineThreeKettlesScene';
import { buildShrineTurningWheelScene } from './shrineTurningWheelScene';
import {
  buildShrineWhirlingBrushScene,
  SHRINE_WHIRLING_BRUSH_CAMERA_PROFILE,
} from './shrineWhirlingBrushScene';
import {
  buildSunmallowOrchardScene,
  ORCHARD_CAMERA_PROFILE,
} from './sunmallowOrchardScene';
import {
  buildTeapotPeakScene,
  PEAK_CAMERA_PROFILE,
} from './teapotPeakScene';
import type { WorldZoneId, ZoneCameraProfile } from './zoneTypes';

export type { WorldZoneId } from './zoneTypes';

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
  /** Active gadget (switches water-jet, Suds Cannon foam pillows, Pressure Lance stream!). */
  readonly equippedGadget?: GadgetId;
  /** True when Kettle-Jet Hopper is unlocked (allows 1-thumb cosy steam-hop & glide!). */
  readonly kettleHopUnlocked?: boolean;
  /** Multiplier for Kettle-Jet Hopper height (e.g. 1.25 during Feather Hop meal buff). */
  readonly hopHeightMultiplier?: number;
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

  // --- Stage 2, 3A & 3B Farming, Gadgets, Creatures, Curio Shelf, Spruce-Ups & Shrines ---
  setEquippedGadget?(gadgetId: GadgetId): void;
  setGadgetTier?(gadgetId: GadgetId, tier: GadgetTier): void;
  triggerKettleHop?(heightMultiplier?: number): void;
  setGoldenCharmCount?(count: number): void;
  syncCurioTeacups?(foundIds: readonly string[]): void;
  syncFarmBeds?(beds: readonly FarmBedState[]): void;
  emitCropSplash?(bedId: string): void;
  syncCreature?(creatureId: CreatureId, state: CreatureState): void;
  triggerCreaturePet?(creatureId: CreatureId): void;
  getCreatureWorldPosition?(creatureId: CreatureId): Vec3Tuple | null;
  syncFarmSpruceUps?(unlockedIds: readonly string[]): void;
  setOrchardGateOpen?(open: boolean): void;
  syncShrineState?(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void;
  triggerShrineCelebration?(): void;

  // --- Characters, Pip's Ping, Ending Kitchen & Tea-Cup Swap Ritual ---
  setPlayerTransform(position: Vec3Tuple, yawRad: number): void;
  triggerPipPing(surfaceId: string | null, uvOverride?: { readonly u: number; readonly v: number }): boolean;
  setTeaTrayState(wrongCupServed: boolean): void;
  playTeaSwapAnimation(): void;
  setProperCuppaActive(active: boolean): void;
  setEndingCompleted?(completed: boolean): void;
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
export type Stage3AWorldController = Stage1WorldController;
export type Stage3BWorldController = Stage1WorldController;
export type Stage3CWorldController = Stage1WorldController;
export type Stage3DWorldController = Stage1WorldController;

const MAREN_MOVE_SPEED = 2.65;
const MAREN_COLLISION_RADIUS = 0.36;
const MAX_WASH_RANGE = 5.6;
const PRESSURE_LANCE_RANGE = 9.5;
const CAMERA_MIN_PITCH = 0.14;
const CAMERA_MAX_PITCH = 0.92;

const ZONE_PROFILES: Readonly<
  Record<
    | 'kitchen'
    | 'farmstead_yard'
    | 'shrine_turning_wheel'
    | 'sunmallow_orchard'
    | 'shrine_foam_bridge'
    | 'shrine_three_kettles'
    | 'pebblecove_harbour'
    | 'shrine_cracked_shell'
    | 'shrine_harbour_rooftops'
    | 'shrine_singing_bell'
    | 'mossglass_greenhouse'
    | 'shrine_steamed_glass'
    | 'shrine_whirling_brush'
    | 'shrine_lantern_grove'
    | 'teapot_peak'
    | 'shrine_four_winds'
    | 'shrine_prism_arch'
    | 'shrine_grand_kettle',
    ZoneCameraProfile
  >
> = {
  kitchen: {
    bgHex: '#FFF4DC',
    fogHex: '#FCEFD6',
    fogDensity: 0.018,
    baseDist: 4.35,
    defaultPitch: 0.34,
    defaultYaw: 0.0,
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
    defaultYaw: 0.18,
    clampMinX: -9.5,
    clampMaxX: 9.5,
    clampMinZ: -2.1, // Strictly south of cottage facade so camera NEVER clips inside cottage wall or roof!
    clampMaxZ: 10.5,
    clampMaxY: 6.2,
    noGoBoxes: [
      { minX: -4.5, maxX: 4.5, minZ: -8.0, maxZ: -2.1, pushOutZ: -2.1 },
    ],
  },
  shrine_turning_wheel: {
    bgHex: '#E6F4E2',
    fogHex: '#EDF6EA',
    fogDensity: 0.01,
    baseDist: 5.1,
    defaultPitch: 0.36,
    defaultYaw: 0.0,
    clampMinX: -5.2,
    clampMaxX: 5.2,
    clampMinZ: -2.6,
    clampMaxZ: 8.6,
    clampMaxY: 4.8,
  },
  sunmallow_orchard: ORCHARD_CAMERA_PROFILE,
  shrine_foam_bridge: SHRINE_FOAM_BRIDGE_CAMERA_PROFILE,
  shrine_three_kettles: SHRINE_THREE_KETTLES_CAMERA_PROFILE,
  pebblecove_harbour: HARBOUR_CAMERA_PROFILE,
  shrine_cracked_shell: SHRINE_CRACKED_SHELL_CAMERA_PROFILE,
  shrine_harbour_rooftops: SHRINE_HARBOUR_ROOFTOPS_CAMERA_PROFILE,
  shrine_singing_bell: SHRINE_SINGING_BELL_CAMERA_PROFILE,
  mossglass_greenhouse: GREENHOUSE_CAMERA_PROFILE,
  shrine_steamed_glass: SHRINE_STEAMED_GLASS_CAMERA_PROFILE,
  shrine_whirling_brush: SHRINE_WHIRLING_BRUSH_CAMERA_PROFILE,
  shrine_lantern_grove: SHRINE_LANTERN_GROVE_CAMERA_PROFILE,
  teapot_peak: PEAK_CAMERA_PROFILE,
  shrine_four_winds: SHRINE_FOUR_WINDS_CAMERA_PROFILE,
  shrine_prism_arch: SHRINE_PRISM_ARCH_CAMERA_PROFILE,
  shrine_grand_kettle: SHRINE_GRAND_KETTLE_CAMERA_PROFILE,
};

function getZoneProfile(zone: WorldZoneId): ZoneCameraProfile {
  if (zone === 'kitchen') return ZONE_PROFILES.kitchen;
  if (zone === 'shrine_turning_wheel') return ZONE_PROFILES.shrine_turning_wheel;
  if (zone === 'sunmallow_orchard' || zone === 'orchard_main') return ZONE_PROFILES.sunmallow_orchard;
  if (zone === 'shrine_foam_bridge') return ZONE_PROFILES.shrine_foam_bridge;
  if (zone === 'shrine_three_kettles') return ZONE_PROFILES.shrine_three_kettles;
  if (zone === 'pebblecove_harbour' || zone === 'harbour_main') return ZONE_PROFILES.pebblecove_harbour;
  if (zone === 'shrine_cracked_shell') return ZONE_PROFILES.shrine_cracked_shell;
  if (zone === 'shrine_harbour_rooftops') return ZONE_PROFILES.shrine_harbour_rooftops;
  if (zone === 'shrine_singing_bell') return ZONE_PROFILES.shrine_singing_bell;
  if (zone === 'mossglass_greenhouse' || zone === 'greenhouse_main') return ZONE_PROFILES.mossglass_greenhouse;
  if (zone === 'shrine_steamed_glass') return ZONE_PROFILES.shrine_steamed_glass;
  if (zone === 'shrine_whirling_brush') return ZONE_PROFILES.shrine_whirling_brush;
  if (zone === 'shrine_lantern_grove') return ZONE_PROFILES.shrine_lantern_grove;
  if (zone === 'teapot_peak' || zone === 'peak_main') return ZONE_PROFILES.teapot_peak;
  if (zone === 'shrine_four_winds') return ZONE_PROFILES.shrine_four_winds;
  if (zone === 'shrine_prism_arch') return ZONE_PROFILES.shrine_prism_arch;
  if (zone === 'shrine_grand_kettle') return ZONE_PROFILES.shrine_grand_kettle;
  return ZONE_PROFILES.farmstead_yard;
}

/**
 * Mounts the complete Bramblewick multi-zone 3D world (Stage 1 Kitchen +
 * Stage 2 Farmstead Yard & Shrine 1 + Stage 3A Sunmallow Orchard & Shrines 2–3 +
 * Stage 3B Pebblecove Harbour & Shrines 4–6) into `container`.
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
  let kettleHopHeight = 0;
  let kettleHopVel = 0;

  // Local mirrored creature wash states for raycast hit reporting across ALL 5 regions (16 animals)!
  const creatureMirror = new Map<CreatureId, { rescued: boolean; washProgress: number }>([
    ['wool_lamb', { rescued: false, washProgress: 0 }],
    ['speckled_hen', { rescued: false, washProgress: 0 }],
    ['hedge_piglet', { rescued: false, washProgress: 0 }],
    ['orchard_bunny', { rescued: false, washProgress: 0 }],
    ['harbour_seal', { rescued: false, washProgress: 0 }],
    ['puffin_chick', { rescued: false, washProgress: 0 }],
    ['teacup_crab', { rescued: false, washProgress: 0 }],
    ['coastal_otter', { rescued: false, washProgress: 0 }],
    ['barn_owlet', { rescued: false, washProgress: 0 }],
    ['red_squirrel', { rescued: false, washProgress: 0 }],
    ['moss_tortoise', { rescued: false, washProgress: 0 }],
    ['woodland_fox', { rescued: false, washProgress: 0 }],
    ['highland_calf', { rescued: false, washProgress: 0 }],
    ['mountain_goat', { rescued: false, washProgress: 0 }],
    ['pine_marten', { rescued: false, washProgress: 0 }],
    ['meadow_skylark', { rescued: false, washProgress: 0 }],
  ]);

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
  const orchard = buildSunmallowOrchardScene(textures, options.surfaceOverrides);
  const shrineFoam = buildShrineFoamBridgeScene(textures, options.surfaceOverrides);
  const shrineKettles = buildShrineThreeKettlesScene(textures, options.surfaceOverrides);
  const harbour = buildPebblecoveHarbourScene(textures, options.surfaceOverrides);
  const shrineShell = buildShrineCrackedShellScene(textures, options.surfaceOverrides);
  const shrineRooftops = buildShrineHarbourRooftopsScene(textures, options.surfaceOverrides);
  const shrineBell = buildShrineSingingBellScene(textures, options.surfaceOverrides);
  const greenhouse = buildMossglassGreenhouseScene(textures, options.surfaceOverrides);
  const shrineGlass = buildShrineSteamedGlassScene(textures, options.surfaceOverrides);
  const shrineBrush = buildShrineWhirlingBrushScene(textures, options.surfaceOverrides);
  const shrineLantern = buildShrineLanternGroveScene(textures, options.surfaceOverrides);
  const teapotPeak = buildTeapotPeakScene(textures, options.surfaceOverrides);
  const shrineWinds = buildShrineFourWindsScene(textures, options.surfaceOverrides);
  const shrinePrism = buildShrinePrismArchScene(textures, options.surfaceOverrides);
  const shrineGrandKettle = buildShrineGrandKettleScene(textures, options.surfaceOverrides);

  scene.add(
    kitchen.root,
    yard.root,
    shrine.root,
    orchard.root,
    shrineFoam.root,
    shrineKettles.root,
    harbour.root,
    shrineShell.root,
    shrineRooftops.root,
    shrineBell.root,
    greenhouse.root,
    shrineGlass.root,
    shrineBrush.root,
    shrineLantern.root,
    teapotPeak.root,
    shrineWinds.root,
    shrinePrism.root,
    shrineGrandKettle.root,
  );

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

  // Unified lookup map across ALL 101 Stage 1–3D surfaces!
  const allSurfaces = new Map<string, KitchenSurfaceEntry>();
  const surfaceZoneOwner = new Map<string, WorldZoneId>();
  const registerZoneSurfaces = (zoneId: WorldZoneId, map: ReadonlyMap<string, KitchenSurfaceEntry>): void => {
    for (const [id, entry] of map) {
      allSurfaces.set(id, entry);
      surfaceZoneOwner.set(id, zoneId);
    }
  };
  registerZoneSurfaces('kitchen', kitchen.surfaces);
  registerZoneSurfaces('farmstead_yard', yard.surfaces);
  registerZoneSurfaces('shrine_turning_wheel', shrine.surfaces);
  registerZoneSurfaces('sunmallow_orchard', orchard.surfaces);
  registerZoneSurfaces('shrine_foam_bridge', shrineFoam.surfaces);
  registerZoneSurfaces('shrine_three_kettles', shrineKettles.surfaces);
  registerZoneSurfaces('pebblecove_harbour', harbour.surfaces);
  registerZoneSurfaces('shrine_cracked_shell', shrineShell.surfaces);
  registerZoneSurfaces('shrine_harbour_rooftops', shrineRooftops.surfaces);
  registerZoneSurfaces('shrine_singing_bell', shrineBell.surfaces);
  registerZoneSurfaces('mossglass_greenhouse', greenhouse.surfaces);
  registerZoneSurfaces('shrine_steamed_glass', shrineGlass.surfaces);
  registerZoneSurfaces('shrine_whirling_brush', shrineBrush.surfaces);
  registerZoneSurfaces('shrine_lantern_grove', shrineLantern.surfaces);
  registerZoneSurfaces('teapot_peak', teapotPeak.surfaces);
  registerZoneSurfaces('shrine_four_winds', shrineWinds.surfaces);
  registerZoneSurfaces('shrine_prism_arch', shrinePrism.surfaces);
  registerZoneSurfaces('shrine_grand_kettle', shrineGrandKettle.surfaces);

  const renderer = new BramblewickRenderer(container, {
    frameRatePreference: options.initialSettings?.frameRatePreference ?? 'auto_120',
    onContextRestored: () => {
      kitchen.reuploadAllMasksToGpu();
      yard.reuploadAllMasksToGpu();
      shrine.reuploadAllMasksToGpu();
      orchard.reuploadAllMasksToGpu();
      shrineFoam.reuploadAllMasksToGpu();
      shrineKettles.reuploadAllMasksToGpu();
      harbour.reuploadAllMasksToGpu();
      shrineShell.reuploadAllMasksToGpu();
      shrineRooftops.reuploadAllMasksToGpu();
      shrineBell.reuploadAllMasksToGpu();
      greenhouse.reuploadAllMasksToGpu();
      shrineGlass.reuploadAllMasksToGpu();
      shrineBrush.reuploadAllMasksToGpu();
      shrineLantern.reuploadAllMasksToGpu();
      teapotPeak.reuploadAllMasksToGpu();
      shrineWinds.reuploadAllMasksToGpu();
      shrinePrism.reuploadAllMasksToGpu();
      shrineGrandKettle.reuploadAllMasksToGpu();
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
    const isOrchard = zone === 'sunmallow_orchard' || zone === 'orchard_main';
    const isHarbour = zone === 'pebblecove_harbour' || zone === 'harbour_main';
    const isGreenhouse = zone === 'mossglass_greenhouse' || zone === 'greenhouse_main';
    const isPeak = zone === 'teapot_peak' || zone === 'peak_main';
    kitchen.root.visible = zone === 'kitchen';
    yard.root.visible = zone === 'farmstead_yard';
    shrine.root.visible = zone === 'shrine_turning_wheel';
    orchard.root.visible = isOrchard;
    shrineFoam.root.visible = zone === 'shrine_foam_bridge';
    shrineKettles.root.visible = zone === 'shrine_three_kettles';
    harbour.root.visible = isHarbour;
    shrineShell.root.visible = zone === 'shrine_cracked_shell';
    shrineRooftops.root.visible = zone === 'shrine_harbour_rooftops';
    shrineBell.root.visible = zone === 'shrine_singing_bell';
    greenhouse.root.visible = isGreenhouse;
    shrineGlass.root.visible = zone === 'shrine_steamed_glass';
    shrineBrush.root.visible = zone === 'shrine_whirling_brush';
    shrineLantern.root.visible = zone === 'shrine_lantern_grove';
    teapotPeak.root.visible = isPeak;
    shrineWinds.root.visible = zone === 'shrine_four_winds';
    shrinePrism.root.visible = zone === 'shrine_prism_arch';
    shrineGrandKettle.root.visible = zone === 'shrine_grand_kettle';
    particles.setAmbientKitchenEnabled(zone === 'kitchen');
    const profile = getZoneProfile(zone);
    bgColor.set(profile.bgHex);
    fog.color.set(profile.fogHex);
    fog.density = profile.fogDensity;
    lighting.hearthGlow.intensity = zone === 'kitchen' ? 0.85 : 0.0;
  }

  function getActiveZoneData() {
    if (activeZone === 'farmstead_yard') {
      return { surfaces: yard.surfaces, washableMeshes: yard.washableMeshes, obstacles: yard.obstacles, roomBounds: yard.roomBounds, pois: yard.getActivePois() };
    }
    if (activeZone === 'shrine_turning_wheel') {
      return { surfaces: shrine.surfaces, washableMeshes: shrine.washableMeshes, obstacles: shrine.obstacles, roomBounds: shrine.roomBounds, pois: shrine.pois };
    }
    if (activeZone === 'sunmallow_orchard' || activeZone === 'orchard_main') {
      return { surfaces: orchard.surfaces, washableMeshes: orchard.washableMeshes, obstacles: orchard.obstacles, roomBounds: orchard.roomBounds, pois: orchard.pois };
    }
    if (activeZone === 'shrine_foam_bridge') {
      return { surfaces: shrineFoam.surfaces, washableMeshes: shrineFoam.washableMeshes, obstacles: shrineFoam.obstacles, roomBounds: shrineFoam.roomBounds, pois: shrineFoam.pois };
    }
    if (activeZone === 'shrine_three_kettles') {
      return { surfaces: shrineKettles.surfaces, washableMeshes: shrineKettles.washableMeshes, obstacles: shrineKettles.obstacles, roomBounds: shrineKettles.roomBounds, pois: shrineKettles.pois };
    }
    if (activeZone === 'pebblecove_harbour' || activeZone === 'harbour_main') {
      return { surfaces: harbour.surfaces, washableMeshes: harbour.washableMeshes, obstacles: harbour.obstacles, roomBounds: harbour.roomBounds, pois: harbour.pois };
    }
    if (activeZone === 'shrine_cracked_shell') {
      return { surfaces: shrineShell.surfaces, washableMeshes: shrineShell.washableMeshes, obstacles: shrineShell.obstacles, roomBounds: shrineShell.roomBounds, pois: shrineShell.pois };
    }
    if (activeZone === 'shrine_harbour_rooftops') {
      return { surfaces: shrineRooftops.surfaces, washableMeshes: shrineRooftops.washableMeshes, obstacles: shrineRooftops.obstacles, roomBounds: shrineRooftops.roomBounds, pois: shrineRooftops.pois };
    }
    if (activeZone === 'shrine_singing_bell') {
      return { surfaces: shrineBell.surfaces, washableMeshes: shrineBell.washableMeshes, obstacles: shrineBell.obstacles, roomBounds: shrineBell.roomBounds, pois: shrineBell.pois };
    }
    if (activeZone === 'mossglass_greenhouse' || activeZone === 'greenhouse_main') {
      return { surfaces: greenhouse.surfaces, washableMeshes: greenhouse.washableMeshes, obstacles: greenhouse.obstacles, roomBounds: greenhouse.roomBounds, pois: greenhouse.pois };
    }
    if (activeZone === 'shrine_steamed_glass') {
      return { surfaces: shrineGlass.surfaces, washableMeshes: shrineGlass.washableMeshes, obstacles: shrineGlass.obstacles, roomBounds: shrineGlass.roomBounds, pois: shrineGlass.pois };
    }
    if (activeZone === 'shrine_whirling_brush') {
      return { surfaces: shrineBrush.surfaces, washableMeshes: shrineBrush.washableMeshes, obstacles: shrineBrush.obstacles, roomBounds: shrineBrush.roomBounds, pois: shrineBrush.pois };
    }
    if (activeZone === 'shrine_lantern_grove') {
      return { surfaces: shrineLantern.surfaces, washableMeshes: shrineLantern.washableMeshes, obstacles: shrineLantern.obstacles, roomBounds: shrineLantern.roomBounds, pois: shrineLantern.pois };
    }
    if (activeZone === 'teapot_peak' || activeZone === 'peak_main') {
      return { surfaces: teapotPeak.surfaces, washableMeshes: teapotPeak.washableMeshes, obstacles: teapotPeak.obstacles, roomBounds: teapotPeak.roomBounds, pois: teapotPeak.pois };
    }
    if (activeZone === 'shrine_four_winds') {
      return { surfaces: shrineWinds.surfaces, washableMeshes: shrineWinds.washableMeshes, obstacles: shrineWinds.obstacles, roomBounds: shrineWinds.roomBounds, pois: shrineWinds.pois };
    }
    if (activeZone === 'shrine_prism_arch') {
      return { surfaces: shrinePrism.surfaces, washableMeshes: shrinePrism.washableMeshes, obstacles: shrinePrism.obstacles, roomBounds: shrinePrism.roomBounds, pois: shrinePrism.pois };
    }
    if (activeZone === 'shrine_grand_kettle') {
      return { surfaces: shrineGrandKettle.surfaces, washableMeshes: shrineGrandKettle.washableMeshes, obstacles: shrineGrandKettle.obstacles, roomBounds: shrineGrandKettle.roomBounds, pois: shrineGrandKettle.pois };
    }
    return { surfaces: kitchen.surfaces, washableMeshes: kitchen.washableMeshes, obstacles: kitchen.obstacles, roomBounds: kitchen.roomBounds, pois: kitchen.pois };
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
    if (p.noGoBoxes) {
      for (let i = 0; i < p.noGoBoxes.length; i += 1) {
        const b = p.noGoBoxes[i];
        if (pos.x >= b.minX && pos.x <= b.maxX && pos.z >= b.minZ && pos.z <= b.maxZ) {
          pos.z = b.pushOutZ;
        }
      }
    }
  }

  function resolvePlayerCollisions(
    pos: THREE.Vector3,
    bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
    obstacles: readonly KitchenObstacleBox[],
  ): void {
    // Stage 4 polish (#119/#120): 3-pass obstacle push-out with gentle clearance margin
    // so restored saves (even older archived fixtures!) NEVER clip Maren inside furniture/tables.
    for (let pass = 0; pass < 3; pass += 1) {
      pos.x = Math.max(bounds.minX, Math.min(bounds.maxX, pos.x));
      pos.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, pos.z));

      let pushed = false;
      for (let i = 0; i < obstacles.length; i += 1) {
        const box = obstacles[i];
        const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < MAREN_COLLISION_RADIUS * MAREN_COLLISION_RADIUS) {
          pushed = true;
          if (distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = MAREN_COLLISION_RADIUS - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            const ejectMargin = MAREN_COLLISION_RADIUS + 0.04;
            const dMinX = Math.abs(pos.x - box.minX);
            const dMaxX = Math.abs(box.maxX - pos.x);
            const dMinZ = Math.abs(pos.z - box.minZ);
            const dMaxZ = Math.abs(box.maxZ - pos.z);
            const minD = Math.min(dMinX, dMaxX, dMinZ, dMaxZ);
            if (minD === dMinX) pos.x = box.minX - ejectMargin;
            else if (minD === dMaxX) pos.x = box.maxX + ejectMargin;
            else if (minD === dMinZ) pos.z = box.minZ - ejectMargin;
            else pos.z = box.maxZ + ejectMargin;
          }
        }
      }

      pos.x = Math.max(bounds.minX, Math.min(bounds.maxX, pos.x));
      pos.z = Math.max(bounds.minZ, Math.min(bounds.maxZ, pos.z));
      if (!pushed) break;
    }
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

  function getEffectiveWashRange(): number {
    return equippedGadget === 'pressure_lance' ? PRESSURE_LANCE_RANGE : MAX_WASH_RANGE;
  }

  function raycastAtNdc(ndcX: number, ndcY: number): THREE.Intersection | null {
    const zData = getActiveZoneData();
    const maxRange = getEffectiveWashRange();
    _rayHits.length = 0;
    _ndc.set(Math.max(-1, Math.min(1, ndcX)), Math.max(-1, Math.min(1, ndcY)));
    raycaster.setFromCamera(_ndc, camera);
    raycaster.intersectObjects(zData.washableMeshes, false, _rayHits);

    const marenPos = maren.root.position;
    for (let i = 0; i < _rayHits.length; i += 1) {
      const hit = _rayHits[i];
      if (hit.point.distanceTo(marenPos) <= maxRange) {
        return hit;
      }
    }
    return null;
  }

  function raycastCreatureAtNdc(ndcX: number, ndcY: number): CreatureAimHit | null {
    const isOrchard = activeZone === 'sunmallow_orchard' || activeZone === 'orchard_main';
    const isHarbour = activeZone === 'pebblecove_harbour' || activeZone === 'harbour_main';
    const isGreenhouse = activeZone === 'mossglass_greenhouse' || activeZone === 'greenhouse_main';
    const isPeak = activeZone === 'teapot_peak' || activeZone === 'peak_main';
    if (activeZone !== 'farmstead_yard' && !isOrchard && !isHarbour && !isGreenhouse && !isPeak) return null;
    const targets =
      activeZone === 'farmstead_yard'
        ? _creatureRayTargets
        : isOrchard
          ? orchard.getCreatureWashMeshes()
          : isHarbour
            ? harbour.getCreatureWashMeshes()
            : isGreenhouse
              ? greenhouse.getCreatureWashMeshes()
              : teapotPeak.getCreatureWashMeshes();
    if (targets.length === 0) return null;

    _rayHits.length = 0;
    _ndc.set(Math.max(-1, Math.min(1, ndcX)), Math.max(-1, Math.min(1, ndcY)));
    raycaster.setFromCamera(_ndc, camera);
    raycaster.intersectObjects(targets, false, _rayHits);
    if (_rayHits.length === 0) return null;
    const hit = _rayHits[0];
    const dist = hit.point.distanceTo(maren.root.position);
    if (dist > getEffectiveWashRange()) return null;
    const cid = (hit.object.userData.creatureId as CreatureId | undefined) ?? 'wool_lamb';
    const st = creatureMirror.get(cid);
    return {
      creatureId: cid,
      rescued: Boolean(st?.rescued),
      washProgress: st?.washProgress ?? 0,
      worldPoint: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
      distance: dist,
    };
  }

  function pickCreatureTarget(input: FrameInputState): CreatureAimHit | null {
    const isOrchard = activeZone === 'sunmallow_orchard' || activeZone === 'orchard_main';
    const isHarbour = activeZone === 'pebblecove_harbour' || activeZone === 'harbour_main';
    const isGreenhouse = activeZone === 'mossglass_greenhouse' || activeZone === 'greenhouse_main';
    const isPeak = activeZone === 'teapot_peak' || activeZone === 'peak_main';
    if (activeZone !== 'farmstead_yard' && !isOrchard && !isHarbour && !isGreenhouse && !isPeak) return null;

    if (input.directAimActive) {
      const hit = raycastCreatureAtNdc(input.aimNdcX, input.aimNdcY);
      return hit && !hit.rescued ? hit : null;
    }

    const centerHit = raycastCreatureAtNdc(0, 0.04) ?? raycastCreatureAtNdc(0, -0.06);
    if (centerHit && !centerHit.rescued) return centerHit;

    if (autoAimSpray) {
      const candidateIds: readonly CreatureId[] =
        activeZone === 'farmstead_yard'
          ? ['wool_lamb']
          : isOrchard
            ? ['speckled_hen', 'hedge_piglet', 'orchard_bunny']
            : isHarbour
              ? ['harbour_seal', 'puffin_chick', 'teacup_crab', 'coastal_otter']
              : isGreenhouse
                ? ['barn_owlet', 'red_squirrel', 'moss_tortoise', 'woodland_fox']
                : ['highland_calf', 'mountain_goat', 'pine_marten', 'meadow_skylark'];
      _forward.set(Math.sin(playerYaw), 0, Math.cos(playerYaw));
      let bestHit: CreatureAimHit | null = null;
      let bestDist = Infinity;

      for (const cid of candidateIds) {
        const st = creatureMirror.get(cid);
        if (st?.rescued) continue;
        const pos =
          cid === 'wool_lamb'
            ? yard.barnaby.getWorldPosition(_tmpVec)
            : isOrchard
              ? orchard.getCreatureWorldPosition(cid, _tmpVec)
              : isHarbour
                ? harbour.getCreatureWorldPosition(cid, _tmpVec)
                : isGreenhouse
                  ? greenhouse.getCreatureWorldPosition(cid, _tmpVec)
                  : teapotPeak.getCreatureWorldPosition(cid, _tmpVec);
        if (!pos) continue;
        const dist = pos.distanceTo(maren.root.position);
        if (dist > getEffectiveWashRange() * 0.72 || dist >= bestDist) continue;
        const dx = pos.x - maren.root.position.x;
        const dz = pos.z - maren.root.position.z;
        const flatLen = Math.max(0.001, Math.hypot(dx, dz));
        const dot = (dx * _forward.x + dz * _forward.z) / flatLen;
        if (dot > 0.65) {
          bestDist = dist;
          bestHit = {
            creatureId: cid,
            rescued: false,
            washProgress: st?.washProgress ?? 0,
            worldPoint: { x: pos.x, y: pos.y + 0.42, z: pos.z },
            distance: dist,
          };
        }
      }
      if (bestHit) return bestHit;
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
    if (owner === 'sunmallow_orchard') return orchard.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_foam_bridge') return shrineFoam.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_three_kettles') return shrineKettles.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'pebblecove_harbour') return harbour.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_cracked_shell') return shrineShell.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_harbour_rooftops') return shrineRooftops.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_singing_bell') return shrineBell.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'mossglass_greenhouse') return greenhouse.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_steamed_glass') return shrineGlass.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_whirling_brush') return shrineBrush.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_lantern_grove') return shrineLantern.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'teapot_peak') return teapotPeak.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_four_winds') return shrineWinds.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_prism_arch') return shrinePrism.findDirtyWorldPoint(surfaceId, out, uvOverride);
    if (owner === 'shrine_grand_kettle') return shrineGrandKettle.findDirtyWorldPoint(surfaceId, out, uvOverride);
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
      const lambRescued = Boolean(creatureMirror.get('wool_lamb')?.rescued);
      yard.barnaby.getWorldPosition(_tmpVec);
      const dist = Math.hypot(marenPos.x - _tmpVec.x, marenPos.z - _tmpVec.z);
      if (dist <= 1.85 && (closest === null || dist < closest.distance)) {
        closest = {
          kind: 'creature_barnaby',
          label: lambRescued ? 'Pet Barnaby the Woolly Lamb' : 'Wash Gravy Puffball!',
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
      // Temporarily show ALL 18 Stage 1–3D zones during shader compile so zero mid-game hitch occurs on any zone switch!
      kitchen.root.visible = true;
      yard.root.visible = true;
      shrine.root.visible = true;
      orchard.root.visible = true;
      shrineFoam.root.visible = true;
      shrineKettles.root.visible = true;
      harbour.root.visible = true;
      shrineShell.root.visible = true;
      shrineRooftops.root.visible = true;
      shrineBell.root.visible = true;
      greenhouse.root.visible = true;
      shrineGlass.root.visible = true;
      shrineBrush.root.visible = true;
      shrineLantern.root.visible = true;
      teapotPeak.root.visible = true;
      shrineWinds.root.visible = true;
      shrinePrism.root.visible = true;
      shrineGrandKettle.root.visible = true;
      renderer.preWarmShaders(scene, camera);
      applyZoneVisibilityAndAtmosphere(activeZone);
      renderer.renderFrame(scene, camera, 1 / 60, 0);
      onProgress?.(1.0, 'Bramblewick ready!');
    },

    setZone(zoneId: WorldZoneId, spawnOverride?: { readonly position: Vec3Tuple; readonly yawRad: number }): void {
      const prevZone = activeZone;
      activeZone = zoneId;
      kettleHopHeight = 0;
      kettleHopVel = 0;
      applyZoneVisibilityAndAtmosphere(zoneId);
      const profile = getZoneProfile(zoneId);
      cameraPitch = profile.defaultPitch;

      if (spawnOverride) {
        maren.root.position.set(spawnOverride.position.x, spawnOverride.position.y, spawnOverride.position.z);
        playerYaw = spawnOverride.yawRad;
      } else if (zoneId === 'farmstead_yard') {
        // #108 polish: always welcome Maren cleanly in open sunlit courtyard facing South
        // so Almanac fast-travel & Orchard returns never put the Orchard Gate pillar in the foreground!
        maren.root.position.set(0, 0, -1.6);
        playerYaw = yard.spawnFromKitchenYaw;
      } else if (zoneId === 'shrine_turning_wheel') {
        maren.root.position.copy(shrine.spawnPoint);
        playerYaw = shrine.spawnYaw;
      } else if (zoneId === 'sunmallow_orchard' || zoneId === 'orchard_main') {
        if (prevZone === 'shrine_foam_bridge') {
          maren.root.position.copy(orchard.spawnFromShrine2);
          playerYaw = orchard.spawnFromShrine2Yaw;
        } else if (prevZone === 'shrine_three_kettles') {
          maren.root.position.copy(orchard.spawnFromShrine3);
          playerYaw = orchard.spawnFromShrine3Yaw;
        } else {
          maren.root.position.copy(orchard.spawnFromYard);
          playerYaw = orchard.spawnFromYardYaw;
        }
      } else if (zoneId === 'shrine_foam_bridge') {
        maren.root.position.copy(shrineFoam.spawnPoint);
        playerYaw = shrineFoam.spawnYaw;
      } else if (zoneId === 'shrine_three_kettles') {
        maren.root.position.copy(shrineKettles.spawnPoint);
        playerYaw = shrineKettles.spawnYaw;
      } else if (zoneId === 'pebblecove_harbour' || zoneId === 'harbour_main') {
        if (prevZone === 'shrine_cracked_shell') {
          maren.root.position.copy(harbour.spawnFromShrine4);
          playerYaw = Math.PI * 0.5;
        } else if (prevZone === 'shrine_harbour_rooftops') {
          maren.root.position.copy(harbour.spawnFromShrine5);
          playerYaw = 0;
        } else if (prevZone === 'shrine_singing_bell') {
          maren.root.position.copy(harbour.spawnFromShrine6);
          playerYaw = -Math.PI * 0.5;
        } else {
          maren.root.position.copy(harbour.spawnDefault);
          playerYaw = harbour.spawnDefaultYaw;
        }
      } else if (zoneId === 'shrine_cracked_shell') {
        maren.root.position.copy(shrineShell.spawnPoint);
        playerYaw = shrineShell.spawnYaw;
      } else if (zoneId === 'shrine_harbour_rooftops') {
        maren.root.position.copy(shrineRooftops.spawnPoint);
        playerYaw = shrineRooftops.spawnYaw;
      } else if (zoneId === 'shrine_singing_bell') {
        maren.root.position.copy(shrineBell.spawnPoint);
        playerYaw = shrineBell.spawnYaw;
      } else if (zoneId === 'mossglass_greenhouse' || zoneId === 'greenhouse_main') {
        if (prevZone === 'shrine_steamed_glass') {
          maren.root.position.copy(greenhouse.spawnFromShrine7);
          playerYaw = Math.PI * 0.5;
        } else if (prevZone === 'shrine_whirling_brush') {
          maren.root.position.copy(greenhouse.spawnFromShrine8);
          playerYaw = -Math.PI * 0.5;
        } else if (prevZone === 'shrine_lantern_grove') {
          maren.root.position.copy(greenhouse.spawnFromShrine9);
          playerYaw = 0;
        } else {
          maren.root.position.copy(greenhouse.spawnDefault);
          playerYaw = greenhouse.spawnDefaultYaw;
        }
      } else if (zoneId === 'shrine_steamed_glass') {
        maren.root.position.copy(shrineGlass.spawnPoint);
        playerYaw = shrineGlass.spawnYaw;
      } else if (zoneId === 'shrine_whirling_brush') {
        maren.root.position.copy(shrineBrush.spawnPoint);
        playerYaw = shrineBrush.spawnYaw;
      } else if (zoneId === 'shrine_lantern_grove') {
        maren.root.position.copy(shrineLantern.spawnPoint);
        playerYaw = shrineLantern.spawnYaw;
      } else if (zoneId === 'teapot_peak' || zoneId === 'peak_main') {
        if (prevZone === 'shrine_four_winds') {
          maren.root.position.copy(teapotPeak.spawnFromShrine10);
          playerYaw = Math.PI * 0.5;
        } else if (prevZone === 'shrine_prism_arch') {
          maren.root.position.copy(teapotPeak.spawnFromShrine11);
          playerYaw = -Math.PI * 0.5;
        } else if (prevZone === 'shrine_grand_kettle') {
          maren.root.position.copy(teapotPeak.spawnFromShrine12);
          playerYaw = 0;
        } else {
          maren.root.position.copy(teapotPeak.spawnDefault);
          playerYaw = teapotPeak.spawnDefaultYaw;
        }
      } else if (zoneId === 'shrine_four_winds') {
        maren.root.position.copy(shrineWinds.spawnPoint);
        playerYaw = shrineWinds.spawnYaw;
      } else if (zoneId === 'shrine_prism_arch') {
        maren.root.position.copy(shrinePrism.spawnPoint);
        playerYaw = shrinePrism.spawnYaw;
      } else if (zoneId === 'shrine_grand_kettle') {
        maren.root.position.copy(shrineGrandKettle.spawnPoint);
        playerYaw = shrineGrandKettle.spawnYaw;
      } else {
        // #83 polish: always welcome Maren cleanly in open Kitchen center-south (0.4, 1.5) facing North
        // so Kitchen fast-travel & Dutch Door returns frame the full Kitchen, Tea Table & Trophy Tea-Shelf!
        maren.root.position.set(0.4, 0, 1.5);
        playerYaw = Math.PI;
      }

      const zData = getActiveZoneData();
      resolvePlayerCollisions(maren.root.position, zData.roomBounds, zData.obstacles);
      maren.root.rotation.y = playerYaw;
      // Frame each zone from its unobstructed sunlit side!
      if (zoneId === 'farmstead_yard') {
        cameraYaw = 0.18;
      } else if (
        zoneId === 'sunmallow_orchard' ||
        zoneId === 'orchard_main' ||
        zoneId === 'pebblecove_harbour' ||
        zoneId === 'harbour_main' ||
        zoneId === 'mossglass_greenhouse' ||
        zoneId === 'greenhouse_main' ||
        zoneId === 'teapot_peak' ||
        zoneId === 'peak_main'
      ) {
        cameraYaw = profile.defaultYaw;
      } else {
        cameraYaw = 0.0;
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
      if (zoneId === 'sunmallow_orchard' || zoneId === 'orchard_main') return Array.from(orchard.surfaces.keys());
      if (zoneId === 'shrine_foam_bridge') return Array.from(shrineFoam.surfaces.keys());
      if (zoneId === 'shrine_three_kettles') return Array.from(shrineKettles.surfaces.keys());
      if (zoneId === 'pebblecove_harbour' || zoneId === 'harbour_main') return Array.from(harbour.surfaces.keys());
      if (zoneId === 'shrine_cracked_shell') return Array.from(shrineShell.surfaces.keys());
      if (zoneId === 'shrine_harbour_rooftops') return Array.from(shrineRooftops.surfaces.keys());
      if (zoneId === 'shrine_singing_bell') return Array.from(shrineBell.surfaces.keys());
      if (zoneId === 'mossglass_greenhouse' || zoneId === 'greenhouse_main') return Array.from(greenhouse.surfaces.keys());
      if (zoneId === 'shrine_steamed_glass') return Array.from(shrineGlass.surfaces.keys());
      if (zoneId === 'shrine_whirling_brush') return Array.from(shrineBrush.surfaces.keys());
      if (zoneId === 'shrine_lantern_grove') return Array.from(shrineLantern.surfaces.keys());
      if (zoneId === 'teapot_peak' || zoneId === 'peak_main') return Array.from(teapotPeak.surfaces.keys());
      if (zoneId === 'shrine_four_winds') return Array.from(shrineWinds.surfaces.keys());
      if (zoneId === 'shrine_prism_arch') return Array.from(shrinePrism.surfaces.keys());
      if (zoneId === 'shrine_grand_kettle') return Array.from(shrineGrandKettle.surfaces.keys());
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

      // 5. Update Maren (incl. cosy Kettle-Jet Hopper steam-hop & glide!), Pip, and active zone diorama!
      if (input.hopPressed && (context?.kettleHopUnlocked || equippedGadget === 'kettle_hopper') && kettleHopHeight <= 0.05) {
        controller.triggerKettleHop?.(context?.hopHeightMultiplier ?? 1.0);
      }
      if (kettleHopHeight > 0 || kettleHopVel > 0) {
        // Soft buoyant umbrella glide on descent!
        const gravity = kettleHopVel > 0 ? 11.5 : 3.2;
        kettleHopVel -= gravity * dt;
        kettleHopHeight += kettleHopVel * dt;
        if (kettleHopHeight <= 0) {
          kettleHopHeight = 0;
          kettleHopVel = 0;
        }
      }
      const isGliding = kettleHopHeight > 0.15 && kettleHopVel <= 0;

      const aimWorldOrNull = activeAimPt
        ? _aimWorld.set(activeAimPt.x, activeAimPt.y, activeAimPt.z)
        : null;
      maren.update(dt, moveMag, input.spraying, aimWorldOrNull, reducedMotion, kettleHopHeight, isGliding);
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
      } else if (activeZone === 'sunmallow_orchard' || activeZone === 'orchard_main') {
        orchard.update(dt, maren.root.position, reducedMotion, (pos) => {
          particles.emitSpotlessBurst(pos, 0.75);
          particles.emitHeartBurst(pos);
        });
      } else if (activeZone === 'shrine_foam_bridge') {
        shrineFoam.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_three_kettles') {
        shrineKettles.update(dt, reducedMotion);
      } else if (activeZone === 'pebblecove_harbour' || activeZone === 'harbour_main') {
        harbour.update(dt, maren.root.position, reducedMotion, (pos) => {
          particles.emitSpotlessBurst(pos, 0.75);
          particles.emitHeartBurst(pos);
        });
      } else if (activeZone === 'shrine_cracked_shell') {
        shrineShell.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_harbour_rooftops') {
        shrineRooftops.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_singing_bell') {
        shrineBell.update(dt, reducedMotion);
      } else if (activeZone === 'mossglass_greenhouse' || activeZone === 'greenhouse_main') {
        greenhouse.update(dt, maren.root.position, reducedMotion, (pos) => {
          particles.emitSpotlessBurst(pos, 0.75);
          particles.emitHeartBurst(pos);
        });
      } else if (activeZone === 'shrine_steamed_glass') {
        shrineGlass.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_whirling_brush') {
        shrineBrush.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_lantern_grove') {
        shrineLantern.update(dt, reducedMotion);
      } else if (activeZone === 'teapot_peak' || activeZone === 'peak_main') {
        teapotPeak.update(dt, maren.root.position, reducedMotion, (pos) => {
          particles.emitSpotlessBurst(pos, 0.75);
          particles.emitHeartBurst(pos);
        });
      } else if (activeZone === 'shrine_four_winds') {
        shrineWinds.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_prism_arch') {
        shrinePrism.update(dt, reducedMotion);
      } else if (activeZone === 'shrine_grand_kettle') {
        shrineGrandKettle.update(dt, reducedMotion);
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
        else if (owner === 'sunmallow_orchard') orchard.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_foam_bridge') shrineFoam.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_three_kettles') shrineKettles.triggerSurfaceBounce(surfaceId);
        else if (owner === 'pebblecove_harbour') harbour.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_cracked_shell') shrineShell.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_harbour_rooftops') shrineRooftops.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_singing_bell') shrineBell.triggerSurfaceBounce(surfaceId);
        else if (owner === 'mossglass_greenhouse') greenhouse.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_steamed_glass') shrineGlass.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_whirling_brush') shrineBrush.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_lantern_grove') shrineLantern.triggerSurfaceBounce(surfaceId);
        else if (owner === 'teapot_peak') teapotPeak.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_four_winds') shrineWinds.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_prism_arch') shrinePrism.triggerSurfaceBounce(surfaceId);
        else if (owner === 'shrine_grand_kettle') shrineGrandKettle.triggerSurfaceBounce(surfaceId);
        const matchesActive =
          owner === activeZone ||
          (owner === 'sunmallow_orchard' && activeZone === 'orchard_main') ||
          (owner === 'pebblecove_harbour' && activeZone === 'harbour_main') ||
          (owner === 'mossglass_greenhouse' && activeZone === 'greenhouse_main') ||
          (owner === 'teapot_peak' && activeZone === 'peak_main');
        if (matchesActive) {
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

      // Stage 2 & 3A state hydration
      equippedGadget = save.player.equippedGadget;
      for (const [gid, prog] of Object.entries(save.gadgets) as Array<[GadgetId, { tier: GadgetTier } | undefined]>) {
        if (prog) {
          maren.setGadgetTier?.(gid, prog.tier);
        }
      }
      maren.setEquippedGadget(equippedGadget);
      maren.setGoldenCharmCount(save.resources.goldenKettleCharms);
      kitchen.syncCurioTeacups?.(save.curioTeacupsFound);
      kitchen.setEndingCompleted?.(
        Boolean(
          save.endingCompleted ||
            (save.cleanedSurfaceIds.includes('peak:roast_mist_vents') &&
              save.cleanedSurfaceIds.includes('peak:roast_royal_shell') &&
              save.cleanedSurfaceIds.includes('peak:roast_gravy_core')),
        ),
      );
      yard.syncFarmBeds(save.farmBeds);
      orchard.syncFarmBeds(save.farmBeds);
      harbour.syncFarmBeds(save.farmBeds);
      greenhouse.syncFarmBeds(save.farmBeds);
      teapotPeak.syncFarmBeds(save.farmBeds);
      yard.syncFarmSpruceUps(save.farmSpruceUps);
      yard.setOrchardGateOpen(
        save.unlockedShortcuts.includes('orchard_gate') ||
          save.cleanedSurfaceIds.includes('yard:orchard_gate'),
      );

      for (const [cid, cState] of Object.entries(save.creatures) as Array<[CreatureId, CreatureState | undefined]>) {
        if (cState) {
          controller.syncCreature?.(cid, cState);
        }
      }

      const cleanedSet = new Set(save.cleanedSurfaceIds);
      shrine.syncShrineState(save.shrines.shrine_turning_wheel, cleanedSet);
      shrineFoam.syncShrineState(save.shrines.shrine_foam_bridge, save.cleanedSurfaceIds);
      shrineKettles.syncShrineState(save.shrines.shrine_three_kettles, save.cleanedSurfaceIds);
      shrineShell.syncShrineState(save.shrines.shrine_cracked_shell, save.cleanedSurfaceIds);
      shrineRooftops.syncShrineState(save.shrines.shrine_harbour_rooftops, save.cleanedSurfaceIds);
      shrineBell.syncShrineState(save.shrines.shrine_singing_bell, save.cleanedSurfaceIds);
      shrineGlass.syncShrineState(save.shrines.shrine_steamed_glass, save.cleanedSurfaceIds);
      shrineBrush.syncShrineState(save.shrines.shrine_whirling_brush, save.cleanedSurfaceIds);
      shrineLantern.syncShrineState(save.shrines.shrine_lantern_grove, save.cleanedSurfaceIds);
      shrineWinds.syncShrineState(save.shrines.shrine_four_winds, save.cleanedSurfaceIds);
      shrinePrism.syncShrineState(save.shrines.shrine_prism_arch, save.cleanedSurfaceIds);
      shrineGrandKettle.syncShrineState(save.shrines.shrine_grand_kettle, save.cleanedSurfaceIds);

      // Restore active zone from schema v2–v6 SaveData
      const savedZone = save.player.zoneId as WorldZoneId | undefined;
      if (
        savedZone === 'kitchen' ||
        savedZone === 'farmstead_yard' ||
        savedZone === 'shrine_turning_wheel' ||
        savedZone === 'sunmallow_orchard' ||
        savedZone === 'orchard_main' ||
        savedZone === 'shrine_foam_bridge' ||
        savedZone === 'shrine_three_kettles' ||
        savedZone === 'pebblecove_harbour' ||
        savedZone === 'harbour_main' ||
        savedZone === 'shrine_cracked_shell' ||
        savedZone === 'shrine_harbour_rooftops' ||
        savedZone === 'shrine_singing_bell' ||
        savedZone === 'mossglass_greenhouse' ||
        savedZone === 'greenhouse_main' ||
        savedZone === 'shrine_steamed_glass' ||
        savedZone === 'shrine_whirling_brush' ||
        savedZone === 'shrine_lantern_grove' ||
        savedZone === 'teapot_peak' ||
        savedZone === 'peak_main' ||
        savedZone === 'shrine_four_winds' ||
        savedZone === 'shrine_prism_arch' ||
        savedZone === 'shrine_grand_kettle'
      ) {
        activeZone = savedZone;
        applyZoneVisibilityAndAtmosphere(activeZone);
        const prof = getZoneProfile(activeZone);
        cameraPitch = prof.defaultPitch;
        cameraYaw = prof.defaultYaw;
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

    setGadgetTier(gadgetId: GadgetId, tier: GadgetTier): void {
      maren.setGadgetTier?.(gadgetId, tier);
    },

    triggerKettleHop(heightMultiplier = 1.0): void {
      kettleHopVel = 5.4 * Math.max(0.8, Math.min(1.6, heightMultiplier));
      kettleHopHeight = Math.max(kettleHopHeight, 0.08);
      particles.emitKettleHopPuff?.(maren.root.position);
    },

    setGoldenCharmCount(count: number): void {
      maren.setGoldenCharmCount(count);
    },

    syncCurioTeacups(foundIds: readonly string[]): void {
      kitchen.syncCurioTeacups?.(foundIds);
    },

    syncFarmBeds(beds: readonly FarmBedState[]): void {
      yard.syncFarmBeds(beds);
      orchard.syncFarmBeds(beds);
      harbour.syncFarmBeds(beds);
      greenhouse.syncFarmBeds(beds);
      teapotPeak.syncFarmBeds(beds);
    },

    emitCropSplash(bedId: string): void {
      const yardVis = yard.farmBeds.get(bedId);
      if (yardVis && activeZone === 'farmstead_yard') {
        particles.emitCropSplashBurst(yardVis.center);
        return;
      }
      const orchardVis = orchard.farmBeds.get(bedId);
      if (orchardVis && (activeZone === 'sunmallow_orchard' || activeZone === 'orchard_main')) {
        particles.emitCropSplashBurst(orchardVis.center);
        return;
      }
      const harbourVis = harbour.farmBeds.get(bedId);
      if (harbourVis && (activeZone === 'pebblecove_harbour' || activeZone === 'harbour_main')) {
        particles.emitCropSplashBurst(harbourVis.center);
        return;
      }
      const ghVis = greenhouse.farmBeds.get(bedId);
      if (ghVis && (activeZone === 'mossglass_greenhouse' || activeZone === 'greenhouse_main')) {
        particles.emitCropSplashBurst(ghVis.center);
        return;
      }
      const peakVis = teapotPeak.farmBeds.get(bedId);
      if (peakVis && (activeZone === 'teapot_peak' || activeZone === 'peak_main')) {
        particles.emitCropSplashBurst(peakVis.center);
      }
    },

    syncCreature(creatureId: CreatureId, state: CreatureState): void {
      creatureMirror.set(creatureId, { rescued: state.rescued, washProgress: state.washProgress });
      if (creatureId === 'wool_lamb') {
        yard.barnaby.syncState(state.washProgress, state.rescued);
      } else {
        orchard.syncCreature(creatureId, state);
        harbour.syncCreature(creatureId, state);
        greenhouse.syncCreature(creatureId, state);
        teapotPeak.syncCreature(creatureId, state);
        yard.syncRescuedCreature(creatureId, state);
      }
    },

    triggerCreaturePet(creatureId: CreatureId): void {
      if (creatureId === 'wool_lamb') {
        yard.barnaby.triggerPetReaction();
        if (activeZone === 'farmstead_yard') {
          yard.barnaby.getWorldPosition(_tmpVec);
          particles.emitHeartBurst(_tmpVec);
        }
        return;
      }
      if (yard.triggerCreaturePet(creatureId) && activeZone === 'farmstead_yard') {
        const pos = yard.getCreatureWorldPosition(creatureId, _tmpVec);
        if (pos) particles.emitHeartBurst(pos);
      }
    },

    getCreatureWorldPosition(creatureId: CreatureId): Vec3Tuple | null {
      if (creatureId === 'wool_lamb') {
        yard.barnaby.getWorldPosition(_tmpVec);
        return { x: _tmpVec.x, y: _tmpVec.y, z: _tmpVec.z };
      }
      const pos =
        activeZone === 'farmstead_yard'
          ? yard.getCreatureWorldPosition(creatureId, _tmpVec)
          : activeZone === 'pebblecove_harbour' || activeZone === 'harbour_main'
            ? harbour.getCreatureWorldPosition(creatureId, _tmpVec)
            : activeZone === 'mossglass_greenhouse' || activeZone === 'greenhouse_main'
              ? greenhouse.getCreatureWorldPosition(creatureId, _tmpVec)
              : activeZone === 'teapot_peak' || activeZone === 'peak_main'
                ? teapotPeak.getCreatureWorldPosition(creatureId, _tmpVec)
                : orchard.getCreatureWorldPosition(creatureId, _tmpVec);
      return pos ? { x: pos.x, y: pos.y, z: pos.z } : null;
    },

    syncFarmSpruceUps(unlockedIds: readonly string[]): void {
      yard.syncFarmSpruceUps(unlockedIds);
    },

    setOrchardGateOpen(open: boolean): void {
      yard.setOrchardGateOpen(open);
    },

    syncShrineState(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void {
      if (!state || state.shrineId === 'shrine_turning_wheel') {
        shrine.syncShrineState(state, new Set(cleanedSurfaceIds));
      }
      if (!state || state.shrineId === 'shrine_foam_bridge') {
        shrineFoam.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_three_kettles') {
        shrineKettles.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_cracked_shell') {
        shrineShell.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_harbour_rooftops') {
        shrineRooftops.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_singing_bell') {
        shrineBell.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_steamed_glass') {
        shrineGlass.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_whirling_brush') {
        shrineBrush.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_lantern_grove') {
        shrineLantern.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_four_winds') {
        shrineWinds.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_prism_arch') {
        shrinePrism.syncShrineState(state, cleanedSurfaceIds);
      }
      if (!state || state.shrineId === 'shrine_grand_kettle') {
        shrineGrandKettle.syncShrineState(state, cleanedSurfaceIds);
      }
    },

    triggerShrineCelebration(): void {
      if (activeZone === 'shrine_turning_wheel') {
        particles.emitSpotlessBurst(shrine.charmWorldPos, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_foam_bridge') {
        shrineFoam.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineFoam.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_three_kettles') {
        shrineKettles.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineKettles.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_cracked_shell') {
        shrineShell.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineShell.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_harbour_rooftops') {
        shrineRooftops.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineRooftops.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_singing_bell') {
        shrineBell.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineBell.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_steamed_glass') {
        shrineGlass.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineGlass.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_whirling_brush') {
        shrineBrush.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineBrush.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_lantern_grove') {
        shrineLantern.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineLantern.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_four_winds') {
        shrineWinds.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineWinds.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_prism_arch') {
        shrinePrism.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrinePrism.charmPosition, 1.4);
        maren.triggerCelebration();
      } else if (activeZone === 'shrine_grand_kettle') {
        shrineGrandKettle.triggerCharmCelebration();
        particles.emitSpotlessBurst(shrineGrandKettle.charmPosition, 1.4);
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

    setEndingCompleted(completed: boolean): void {
      kitchen.setEndingCompleted?.(completed);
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
      orchard.dispose();
      shrineFoam.dispose();
      shrineKettles.dispose();
      harbour.dispose();
      shrineShell.dispose();
      shrineRooftops.dispose();
      shrineBell.dispose();
      greenhouse.dispose();
      shrineGlass.dispose();
      shrineBrush.dispose();
      shrineLantern.dispose();
      teapotPeak.dispose();
      shrineWinds.dispose();
      shrinePrism.dispose();
      shrineGrandKettle.dispose();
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
