import * as THREE from 'three';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  GrimeType,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SUNMALLOW_ORCHARD_SURFACES } from '../data/orchard';
import type { KitchenTextureLibrary } from '../render/textures';
import { createWashableSurface } from '../render/washableMaterial';
import {
  createWashableCreature,
  type WashableCreatureRig,
} from './creatures';
import type {
  KitchenObstacleBox,
  KitchenPoi,
  KitchenSurfaceConfigOverride,
  KitchenSurfaceEntry,
} from './kitchenScene';
import {
  buildVisibleBoxParts,
  ensureVertexColors,
  ensureWashUv1,
  findWorldPointForWashUv,
  makePolarWashableDisc,
  mergeColoredGeometries,
  mergeStaticGeometries,
  mergeWashableParts,
  transformGeometry,
  type ColoredGeoPart,
  type WashableSubPart,
} from './washableGeometry';
import {
  animateFarmBedVisuals,
  buildCropVisualMeshes,
  syncFarmBedVisuals,
  type SharedFarmBedVisual,
  type ZoneCameraProfile,
} from './zoneTypes';

export const ORCHARD_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#D5EFF8',
  fogHex: '#E7F5EC',
  fogDensity: 0.0065,
  baseDist: 5.7,
  defaultPitch: 0.44,
  defaultYaw: 0.16,
  clampMinX: -10.2,
  clampMaxX: 10.2,
  clampMinZ: -3.0, // Strictly south of Waterwheel Mill & north cliffline
  clampMaxZ: 11.4,
  clampMaxY: 6.5,
  noGoBoxes: [
    // Never allow orbiting inside the Waterwheel Mill building footprint
    { minX: -6.8, maxX: -1.6, minZ: -7.5, maxZ: -2.1, pushOutZ: -2.1 },
  ],
};

export const DEFAULT_ORCHARD_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'orchard:waterwheel_mill': { displayName: 'Sunmallow Waterwheel Mill', maskTier: 'hero', grimeType: 'roast_grime', material: 'wood' },
  'orchard:cider_press': { displayName: 'Apple Cider Press', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'orchard:honeybee_pergola': { displayName: 'Honeybee Clover Pergola', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'orchard:old_stone_bridge': { displayName: 'Old Stone Millstream Bridge', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'stone' },
  'orchard:bed_west': { displayName: 'West Orchard Terrace Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'orchard:bed_east': { displayName: 'East Orchard Terrace Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'orchard:picnic_gazebo': { displayName: 'Sunmallow Picnic Gazebo', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'orchard:curio_waterfall': { displayName: 'Waterfall Blossom Teacup', maskTier: 'small', grimeType: 'roast_grime', material: 'ceramic' },
  'orchard:curio_millwall': { displayName: 'Millwall Honeycomb Teacup', maskTier: 'small', grimeType: 'sticky_glaze', material: 'ceramic' },
  'orchard:curio_arbour': { displayName: 'Arbour Lavender Teacup', maskTier: 'small', grimeType: 'roast_grime', material: 'ceramic' },
};

const ORCHARD_BED_LAYOUT: ReadonlyArray<{
  readonly bedId: string;
  readonly surfaceId: string;
  readonly x: number;
  readonly z: number;
}> = [
  { bedId: 'bed:orchard_west', surfaceId: 'orchard:bed_west', x: -3.25, z: 3.95 },
  { bedId: 'bed:orchard_east', surfaceId: 'orchard:bed_east', x: 3.65, z: 3.95 },
];

export interface SunmallowOrchardBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly farmBeds: ReadonlyMap<string, SharedFarmBedVisual>;
  readonly spawnFromYard: THREE.Vector3;
  readonly spawnFromYardYaw: number;
  readonly spawnFromBridge: THREE.Vector3;
  readonly spawnFromBridgeYaw: number;
  readonly spawnFromShrine2: THREE.Vector3;
  readonly spawnFromShrine2Yaw: number;
  readonly spawnFromShrine3: THREE.Vector3;
  readonly spawnFromShrine3Yaw: number;
  getCreatureWashMeshes(): THREE.Object3D[];
  syncFarmBeds(beds: readonly FarmBedState[]): void;
  syncCreature(creatureId: CreatureId, state: CreatureState): void;
  getCreatureWorldPosition(creatureId: CreatureId, out: THREE.Vector3): THREE.Vector3 | null;
  triggerSurfaceBounce(surfaceId: string): void;
  findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean;
  reuploadAllMasksToGpu(): void;
  update(
    dtSec: number,
    marenPos: THREE.Vector3,
    reducedMotion: boolean,
    onCreatureBurst?: (pos: THREE.Vector3) => void,
  ): void;
  dispose(): void;
}

/**
 * Builds Stage 3A Region 1: Sunmallow Orchard & Millstream!
 * - Sunlit golden orchard meadow bisected by a sparkling turquoise millstream
 * - All 10 exact washable Stage 3A orchard surfaces (100% reachable, zero occlusion!)
 * - Spinning Waterwheel Mill, Apple Cider Press, Honeybee Pergola (with hovering bees when clean!),
 *   Old Stone Bridge shortcut, 2 Raised Orchard Beds (with 3D crops), Picnic Gazebo,
 *   3 Washable Porcelain Curio Teacups, 3 Bram Sticky Note relays, and Creatures #2–4!
 * - ALL perimeter apple trees strictly outside fence & camera orbit ring (zero sightline obstruction!)
 * - Strictly shares unified OpaquePBR & WashableSurfaceMaterial (0 new WebGL shader programs!).
 */
export function buildSunmallowOrchardScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): SunmallowOrchardBuild {
  const root = new THREE.Group();
  root.name = 'SunmallowOrchard';

  const overrideMap = new Map<string, KitchenSurfaceConfigOverride>();
  if (overrides) {
    for (const o of overrides) overrideMap.set(o.surfaceId, o);
  }

  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    ownedMats.push(m);
    return m;
  };

  const surfaces = new Map<string, KitchenSurfaceEntry>();
  const washableMeshes: THREE.Object3D[] = [];

  const canonicalMap = new Map(SUNMALLOW_ORCHARD_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_ORCHARD_SURFACE_SPECS[surfaceId];
    const ov = overrideMap.get(surfaceId);
    return {
      displayName: ov?.displayName ?? canonical?.displayName ?? base.displayName,
      maskTier: ov?.maskTier ?? canonical?.maskTier ?? base.maskTier,
      grimeType: ov?.grimeType ?? canonical?.grimeType ?? base.grimeType,
      material: ov?.material ?? canonical?.material ?? base.material,
    };
  };

  const registerWashable = (
    surfaceId: string,
    geometry: THREE.BufferGeometry,
    propGroup: THREE.Group,
    matOpts: {
      color?: THREE.ColorRepresentation;
      map?: THREE.Texture | null;
      roughness?: number;
      metalness?: number;
      castShadow?: boolean;
    },
    celebrationRadius = 1.0,
  ): KitchenSurfaceEntry => {
    const spec = getSpec(surfaceId);
    ensureWashUv1(geometry);
    ensureVertexColors(geometry);
    trackGeo(geometry);

    const handle = createWashableSurface({
      surfaceId,
      maskTier: spec.maskTier,
      grimeType: spec.grimeType,
      color: matOpts.color ?? '#FFFFFF',
      map: matOpts.map ?? textures.whitePixel,
      roughness: matOpts.roughness ?? 0.68,
      metalness: matOpts.metalness ?? 0.04,
      organicBorder: false,
    });

    const mesh = new THREE.Mesh(geometry, handle.material);
    mesh.castShadow = matOpts.castShadow ?? false;
    mesh.receiveShadow = true;
    mesh.name = `washable:${surfaceId}`;
    mesh.userData.surfaceId = surfaceId;
    propGroup.add(mesh);

    propGroup.updateWorldMatrix(true, false);
    geometry.computeBoundingBox();
    const worldCenter = new THREE.Vector3();
    if (geometry.boundingBox) {
      geometry.boundingBox.getCenter(worldCenter);
    }
    worldCenter.applyMatrix4(propGroup.matrixWorld);

    const entry: KitchenSurfaceEntry = {
      surfaceId,
      displayName: spec.displayName,
      maskTier: spec.maskTier,
      grimeType: spec.grimeType,
      materialSound: spec.material,
      handle,
      mesh,
      propGroup,
      worldCenter,
      celebrationRadius,
      bounceTimer: 0,
      baseY: propGroup.position.y,
    };
    surfaces.set(surfaceId, entry);
    washableMeshes.push(mesh);
    return entry;
  };

  // Unified OpaquePBR materials (0 extra WebGL shader programs!)
  const meadowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F4F7DE', // Warm sunlit golden-meadow tint distinct from Farmstead Yard!
      map: textures.meadowGrass,
      vertexColors: true,
      roughness: 0.9,
    }),
  );
  const cobbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F5E7CE',
      map: textures.cobbleStone,
      vertexColors: true,
      roughness: 0.82,
    }),
  );
  const plasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F8EFE0',
      map: textures.plasterWall,
      vertexColors: true,
      roughness: 0.86,
    }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.68,
    }),
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4BB4C8',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.08,
    }),
  );
  const glowGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFE588',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#F2B83B',
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
  );

  const staticDecorParts: ColoredGeoPart[] = [];
  const cobblePathGeos: THREE.BufferGeometry[] = [];

  // -------------------------------------------------------------------------
  // 1. Sunlit Golden Orchard Island, Sparkling Millstream & Cobble Paths
  // -------------------------------------------------------------------------
  const meadowGeo = ensureVertexColors(new THREE.CircleGeometry(18.5, 44));
  meadowGeo.rotateX(-Math.PI / 2);
  const meadowMesh = new THREE.Mesh(trackGeo(meadowGeo), meadowMat);
  meadowMesh.receiveShadow = true;
  root.add(meadowMesh);

  // Sparkling North-South Millstream ribbon & bubbling north waterfall cascade!
  const streamGeo = ensureVertexColors(new THREE.PlaneGeometry(2.05, 16.5));
  streamGeo.rotateX(-Math.PI / 2);
  streamGeo.translate(0.2, 0.025, 0.5);
  const streamMesh = new THREE.Mesh(trackGeo(streamGeo), waterMat);
  root.add(streamMesh);

  // North stone waterfall terrace backdrop feeding the Millstream
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(3.4, 1.35, 1.2), [0.2, 0.68, -6.15]), color: '#CFC4B0' },
    { geometry: transformGeometry(new THREE.BoxGeometry(1.55, 1.15, 0.22), [0.2, 0.58, -5.5]), color: '#62C8DA' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.45, 10, 8), [-1.25, 0.35, -5.35]), color: '#D7CBB6' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.42, 10, 8), [1.65, 0.32, -5.25]), color: '#D7CBB6' },
  );

  const pushPath = (w: number, d: number, x: number, z: number): void => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * (w / 2.2), uv.getY(i) * (d / 2.2));
    }
    g.translate(x, 0.014, z);
    cobblePathGeos.push(g);
  };
  pushPath(15.2, 1.85, 0.0, 2.2); // Main East-West Orchard avenue across Old Stone Bridge!
  pushPath(1.9, 6.8, -3.5, -0.5); // Path north to Waterwheel Mill & Cider Press
  pushPath(1.9, 6.8, 4.6, -0.8); // Path north to Honeybee Pergola & Shrine 3
  const pathsMesh = new THREE.Mesh(trackGeo(mergeStaticGeometries(cobblePathGeos)), cobbleMat);
  pathsMesh.receiveShadow = true;
  root.add(pathsMesh);

  // Low lavender-stone perimeter orchard wall & sunlit perimeter apple trees STRICTLY OUTSIDE camera orbit ring!
  const addLowWall = (x1: number, z1: number, x2: number, z2: number): void => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const ang = Math.atan2(x2 - x1, z2 - z1);
    staticDecorParts.push({
      geometry: transformGeometry(new THREE.BoxGeometry(0.32, 0.56, len), [(x1 + x2) * 0.5, 0.28, (z1 + z2) * 0.5], [0, ang, 0]),
      color: '#DCD0BC',
    });
  };
  addLowWall(-8.8, -5.8, -8.8, 0.4);
  addLowWall(-8.8, 3.6, -8.8, 6.6);
  addLowWall(-8.8, 6.6, 8.8, 6.6);
  addLowWall(8.8, -5.8, 8.8, 6.6);

  // Sunmallow Orchard painted-clay apple trees placed strictly outside x < -10.8 / x > 10.8 / z < -8.2 (ZERO camera blocking!)
  for (const [tx, tz, s] of [
    [-11.8, -4.5, 1.25],
    [-11.4, 1.2, 1.15],
    [-11.2, 6.2, 1.1],
    [-7.8, -9.2, 1.3],
    [0.0, -9.6, 1.25],
    [7.8, -9.2, 1.3],
    [11.6, -4.2, 1.2],
    [11.4, 1.8, 1.15],
    [11.2, 6.4, 1.1],
  ]) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.24 * s, 0.34 * s, 1.8 * s, 10), [tx, 0.9 * s, tz]), color: '#8C5B38' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(1.3 * s, 1), [tx, 2.5 * s, tz], [0, 0, 0], [1.12, 0.92, 1.12]), color: '#7BB45A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14 * s, 8, 6), [tx + 0.55 * s, 2.2 * s, tz + 0.55 * s]), color: '#E85A4F' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13 * s, 8, 6), [tx - 0.5 * s, 2.6 * s, tz + 0.45 * s]), color: '#F5C44C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13 * s, 8, 6), [tx + 0.15 * s, 2.9 * s, tz - 0.45 * s]), color: '#E85A4F' },
    );
  }

  // West Orchard Gate Return Archway -> Farmstead Yard!
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 2.4, 0.42), [-8.4, 1.2, 0.75]), color: '#E3D7C2' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 2.4, 0.42), [-8.4, 1.2, 3.25]), color: '#E3D7C2' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.5, 0.32, 3.1), [-8.4, 2.52, 2.0]), color: '#9E6E42' },
  );

  // Shrine 2 (Foam Bridge) sunlit stepping-stone signpost by the Millstream (North Center)
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.42, 0.48, 0.14, 12), [0.2, 0.07, -2.55]), color: '#E7DCC6' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 1.1, 0.28), [-0.85, 0.55, -2.55]), color: '#E8DEC9' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 1.1, 0.28), [1.25, 0.55, -2.55]), color: '#E8DEC9' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-0.85, 1.22, -2.55]), color: '#6CD2E3' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [1.25, 1.22, -2.55]), color: '#6CD2E3' },
  );

  // Shrine 3 (Three Kettles) sunlit arched stone orchard vault doorway (North-East)
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 2.25, 0.42), [6.05, 1.12, -4.45]), color: '#E6DAC4' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 2.25, 0.42), [7.95, 1.12, -4.45]), color: '#E6DAC4' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.45, 0.34, 0.52), [7.0, 2.38, -4.45]), color: '#D4834C' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 10, 8), [7.0, 2.72, -4.45]), color: '#F4C954' },
  );

  // -------------------------------------------------------------------------
  // 2. ALL 10 EXACT STAGE 3A WASHABLE SURFACES (100% REACHABLE!)
  // -------------------------------------------------------------------------

  // 1. `orchard:waterwheel_mill` (hero 128×128, wood, roast_grime) — North-West Mill + Spinning Wheel!
  const millWheelGroup = new THREE.Group();
  millWheelGroup.position.set(-1.72, 1.22, -4.35);
  root.add(millWheelGroup);

  const millAqueductWater = new THREE.Mesh(
    trackGeo(ensureVertexColors(new THREE.BoxGeometry(2.4, 0.14, 0.42))),
    waterMat,
  );
  millAqueductWater.position.set(-0.6, 2.42, -4.35);
  millAqueductWater.visible = false;
  root.add(millAqueductWater);

  {
    const millBody = new THREE.Mesh(
      trackGeo(ensureVertexColors(new THREE.BoxGeometry(3.7, 2.9, 2.6))),
      plasterMat,
    );
    millBody.position.set(-4.35, 1.45, -4.55);
    millBody.castShadow = true;
    millBody.receiveShadow = true;
    root.add(millBody);

    // Mill terracotta roof, timber beams, wooden aqueduct chute & chimney
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.ConeGeometry(3.15, 1.9, 4), [-4.35, 3.82, -4.55], [0, Math.PI / 4, 0], [1.05, 1.0, 0.8]), color: '#C96B47' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.55, 0.22, 0.56), [-0.6, 2.34, -4.35]), color: '#9E6E42' },
      // Brass wheel hub axle
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 12), [-1.72, 1.22, -4.35], [Math.PI / 2, 0, 0]), color: '#E0AF4E' },
    );

    // Washable hero Mill facade (+Z south wall) + giant polar-UV Waterwheel packed edge-to-edge (100% reachability!)
    const millGroup = new THREE.Group();
    millGroup.position.set(-4.35, 0, -4.55);
    root.add(millGroup);

    const facadeGeo = new THREE.PlaneGeometry(3.55, 2.65, 1, 1);
    facadeGeo.translate(0, 1.38, 1.41);
    ensureWashUv1(facadeGeo);
    const fUv1 = facadeGeo.getAttribute('uv1');
    for (let i = 0; i < fUv1.count; i += 1) {
      fUv1.setXY(i, fUv1.getX(i) * 0.56, fUv1.getY(i));
    }

    const wheelGeo = makePolarWashableDisc(new THREE.RingGeometry(0.24, 1.08, 22), 0.24, 1.08, 'xy');
    wheelGeo.translate(2.63, 1.22, 0.36);
    const wUv1 = wheelGeo.getAttribute('uv1');
    for (let i = 0; i < wUv1.count; i += 1) {
      wUv1.setXY(i, 0.56 + wUv1.getX(i) * 0.44, wUv1.getY(i));
    }

    const millWashGeo = mergeStaticGeometries([facadeGeo, wheelGeo]);

    registerWashable('orchard:waterwheel_mill', millWashGeo, millGroup, {
      color: '#F3DFC1',
      map: textures.butcherBlock,
      roughness: 0.7,
      castShadow: true,
    }, 1.8);

    // Spinning decorative wooden wheel paddles that rotate smoothly once mill is spotless!
    const paddleParts: ColoredGeoPart[] = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      paddleParts.push({
        geometry: transformGeometry(
          new THREE.BoxGeometry(0.22, 0.12, 0.42),
          [Math.cos(a) * 1.02, Math.sin(a) * 1.02, 0],
          [0, 0, a],
        ),
        color: '#9C6B42',
      });
    }
    paddleParts.push({
      geometry: transformGeometry(new THREE.TorusGeometry(0.95, 0.06, 8, 20), [0, 0, 0]),
      color: '#B57F4C',
    });
    millWheelGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(paddleParts)), decorMat));
  }

  // 2. `orchard:cider_press` (medium 64×64, wood, sticky_glaze) — West Orchard Terrace!
  {
    const pressGroup = new THREE.Group();
    pressGroup.position.set(-5.35, 0, 0.45);
    root.add(pressGroup);

    const pressParts: WashableSubPart[] = [
      // Open room-facing (+Z, +X, +Y) oak cider press vat & timber table!
      ...buildVisibleBoxParts({
        width: 1.65,
        height: 0.92,
        depth: 1.35,
        offsetY: 0.46,
        faces: { pz: true, px: true, py: true, nx: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
    ];
    staticDecorParts.push(
      // Cider press timber arch frame, copper press screw & rosy Sunmallow apple basket!
      { geometry: transformGeometry(new THREE.BoxGeometry(0.16, 1.45, 0.16), [-6.05, 1.55, 0.45]), color: '#9A693E' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.16, 1.45, 0.16), [-4.65, 1.55, 0.45]), color: '#9A693E' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.62, 0.18, 0.22), [-5.35, 2.28, 0.45]), color: '#A77442' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.065, 0.065, 1.25, 10), [-5.35, 1.62, 0.45]), color: '#D47D4A' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.24, 0.032, 8, 14), [-5.35, 2.42, 0.45], [Math.PI / 2, 0, 0]), color: '#E0AF4E' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.26, 0.42, 12), [-6.45, 0.21, 0.95]), color: '#B87F46' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 6), [-6.5, 0.46, 0.9]), color: '#E85A4F' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 6), [-6.35, 0.46, 1.02]), color: '#F5C44C' },
    );

    registerWashable('orchard:cider_press', mergeWashableParts(pressParts), pressGroup, {
      color: '#DFB076',
      map: textures.butcherBlock,
      roughness: 0.68,
      castShadow: true,
    }, 1.2);
  }

  // 3. `orchard:honeybee_pergola` (medium 64×64, wood, sticky_glaze) — North-East Sunlit Arbour + Hovering Bees!
  const beeOrbitGroup = new THREE.Group();
  beeOrbitGroup.position.set(4.1, 1.75, -3.3);
  beeOrbitGroup.visible = false;
  root.add(beeOrbitGroup);

  const beeMeshes: THREE.Mesh[] = [];
  for (let b = 0; b < 5; b += 1) {
    const bee = new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.08, 10, 8), [0, 0, 0], [0, 0, 0], [0.85, 0.85, 1.25]), color: '#F5C83B' },
          { geometry: transformGeometry(new THREE.TorusGeometry(0.068, 0.018, 6, 10), [0, 0, 0]), color: '#2B201A' },
          { geometry: transformGeometry(new THREE.SphereGeometry(0.055, 8, 6), [-0.07, 0.06, 0], [0, 0, 0], [1.2, 0.25, 0.8]), color: '#FFFDF5' },
          { geometry: transformGeometry(new THREE.SphereGeometry(0.055, 8, 6), [0.07, 0.06, 0], [0, 0, 0], [1.2, 0.25, 0.8]), color: '#FFFDF5' },
        ]),
      ),
      decorMat,
    );
    beeOrbitGroup.add(bee);
    beeMeshes.push(bee);
  }

  {
    const pergolaGroup = new THREE.Group();
    pergolaGroup.position.set(4.1, 0, -3.3);
    root.add(pergolaGroup);

    // Non-overlapping painted-wood garden bench & exposed front clover deck (zero buried washable faces!)
    const pergolaParts: WashableSubPart[] = [
      ...buildVisibleBoxParts({
        width: 2.35,
        height: 0.2,
        depth: 0.735,
        offsetY: 0.1,
        offsetZ: 0.3575,
        faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 1.95,
        height: 0.5,
        depth: 0.62,
        offsetY: 0.45,
        offsetZ: -0.32,
        faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
    ];

    staticDecorParts.push(
      // Rear timber deck base beneath the bench so lower washable deck has zero buried area
      { geometry: transformGeometry(new THREE.BoxGeometry(2.35, 0.2, 0.715), [4.1, 0.1, -3.6675]), color: '#E6DBC5' },
      // Pergola timber corner posts, sunlit overhead trellis beams & blooming clover garlands!
      { geometry: transformGeometry(new THREE.BoxGeometry(0.16, 2.25, 0.16), [2.98, 1.12, -3.95]), color: '#F2E7D2' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.16, 2.25, 0.16), [5.22, 1.12, -3.95]), color: '#F2E7D2' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.16, 2.25, 0.16), [2.98, 1.12, -2.65]), color: '#F2E7D2' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.16, 2.25, 0.16), [5.22, 1.12, -2.65]), color: '#F2E7D2' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.65, 0.16, 1.75), [4.1, 2.28, -3.3]), color: '#E8D9BE' },
      // Golden clover blossoms draping the pergola rafters!
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.32, 0), [3.3, 2.38, -2.65]), color: '#78B659' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.34, 0), [4.1, 2.42, -2.6]), color: '#86C465' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.32, 0), [4.9, 2.38, -2.65]), color: '#78B659' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 6), [3.55, 2.44, -2.48]), color: '#F9D65C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 6), [4.55, 2.44, -2.48]), color: '#F59BB3' },
    );

    registerWashable('orchard:honeybee_pergola', mergeWashableParts(pergolaParts), pergolaGroup, {
      color: '#F3EAD8',
      map: textures.sageWood,
      roughness: 0.72,
    }, 1.35);
  }

  // 4. `orchard:old_stone_bridge` (medium 64×64, stone, sticky_glaze) — Millstream Shortcut Bridge!
  const bridgeLanterns = new THREE.Group();
  bridgeLanterns.visible = false;
  root.add(bridgeLanterns);
  {
    const lanternParts: ColoredGeoPart[] = [];
    for (const [lx, lz] of [[-1.35, 1.25], [1.75, 1.25], [-1.35, 3.15], [1.75, 3.15]]) {
      lanternParts.push({
        geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 8), [lx, 0.96, lz]),
        color: '#FFE588',
      });
    }
    bridgeLanterns.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(lanternParts)), glowGoldMat));

    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(0.2, 0, 2.2);
    root.add(bridgeGroup);

    // Wide unobstructed flat stone bridge deck + low cobble side curbs (100% reachable!)
    const bridgeParts = buildVisibleBoxParts({
      width: 3.3,
      height: 0.24,
      depth: 2.05,
      offsetY: 0.12,
      faces: { py: true, pz: true, nz: false, px: false, nx: false, ny: false },
      uvScale: 0.85,
    });
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(3.35, 0.42, 0.2), [0.2, 0.44, 1.25]), color: '#D8CCB6' },
      { geometry: transformGeometry(new THREE.BoxGeometry(3.35, 0.42, 0.2), [0.2, 0.44, 3.15]), color: '#D8CCB6' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 0.72, 0.28), [-1.35, 0.48, 1.25]), color: '#E6DAC4' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 0.72, 0.28), [1.75, 0.48, 1.25]), color: '#E6DAC4' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 0.72, 0.28), [-1.35, 0.48, 3.15]), color: '#E6DAC4' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 0.72, 0.28), [1.75, 0.48, 3.15]), color: '#E6DAC4' },
    );

    registerWashable('orchard:old_stone_bridge', mergeWashableParts(bridgeParts), bridgeGroup, {
      color: '#EFE5D2',
      map: textures.cobbleStone,
      roughness: 0.8,
    }, 1.5);
  }

  // 5–6. `orchard:bed_west` & `orchard:bed_east` — 2 Raised Orchard Terrace Farm Beds + 3D Crops!
  const farmBeds = new Map<string, SharedFarmBedVisual>();
  for (const bedDef of ORCHARD_BED_LAYOUT) {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(bedDef.x, 0, bedDef.z);
    root.add(bedGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z - 0.58]), color: '#B87F46' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z + 0.58]), color: '#B87F46' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x - 0.82, 0.14, bedDef.z]), color: '#A8703B' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x + 0.82, 0.14, bedDef.z]), color: '#A8703B' },
    );

    const soilGeo = new THREE.PlaneGeometry(1.56, 1.08, 1, 1);
    soilGeo.rotateX(-Math.PI / 2);
    soilGeo.translate(0, 0.24, 0);

    registerWashable(bedDef.surfaceId, soilGeo, bedGroup, {
      color: '#FFFFFF',
      map: textures.gardenSoil,
      roughness: 0.92,
    }, 0.9);

    const cropRoot = new THREE.Group();
    cropRoot.position.set(0, 0.24, 0);
    bedGroup.add(cropRoot);

    const { cropMeshes, boostGlowMesh } = buildCropVisualMeshes(decorMat, waterMat, trackGeo);
    // Attach only the planted crop mesh dynamically inside syncFarmBedVisuals -> 0 draw cost for unplanted crops!

    farmBeds.set(bedDef.bedId, {
      bedId: bedDef.bedId,
      surfaceId: bedDef.surfaceId,
      center: new THREE.Vector3(bedDef.x, 0.28, bedDef.z),
      cropRoot,
      cropMeshes,
      boostGlowMesh,
      cropId: null,
      growth: 0,
      wateredBoostSec: 0,
    });
  }

  // 7. `orchard:picnic_gazebo` (medium 64×64, wood, roast_grime) — East Orchard Picnic Terrace!
  {
    const gazeboGroup = new THREE.Group();
    gazeboGroup.position.set(5.35, 0, 0.55);
    root.add(gazeboGroup);

    const gazeboParts: WashableSubPart[] = [
      // Open unobstructed picnic table top + south & west seating bench tops!
      ...buildVisibleBoxParts({
        width: 1.75,
        height: 0.14,
        depth: 1.05,
        offsetY: 0.78,
        faces: { py: true, pz: true, nx: true, px: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 1.65,
        height: 0.12,
        depth: 0.42,
        offsetY: 0.42,
        offsetZ: 0.85,
        faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
    ];
    staticDecorParts.push(
      // Timber table legs, sunny orchard umbrella post & red-and-cream sunshade!
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.06, 0.07, 0.74, 8), [4.65, 0.37, 0.55]), color: '#9C6B42' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.06, 0.07, 0.74, 8), [6.05, 0.37, 0.55]), color: '#9C6B42' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.045, 0.055, 2.35, 8), [5.35, 1.35, 0.55]), color: '#B58250' },
      { geometry: transformGeometry(new THREE.ConeGeometry(1.42, 0.48, 8), [5.35, 2.58, 0.55]), color: '#E88A6B' },
    );

    registerWashable('orchard:picnic_gazebo', mergeWashableParts(gazeboParts), gazeboGroup, {
      color: '#E5BD86',
      map: textures.butcherBlock,
      roughness: 0.68,
    }, 1.25);
  }

  // 8–10. Three Washable Porcelain Curio Teacups on sunlit stone/oak display plinths!
  //       Edge-to-edge UV split (u in [0..0.5] polar saucer, u in [0.5..1.0] sculpted rounded teacup bowl -> 100% reachability!)
  const curioCupStaticProfile = [
    new THREE.Vector2(0.0, 0.66),
    new THREE.Vector2(0.16, 0.67),
    new THREE.Vector2(0.24, 0.78),
    new THREE.Vector2(0.27, 0.94),
    new THREE.Vector2(0.28, 1.02),
    new THREE.Vector2(0.24, 1.03),
    new THREE.Vector2(0.0, 1.01),
  ];
  const curioCupWashableProfile = [
    new THREE.Vector2(0.16, 0.67),
    new THREE.Vector2(0.24, 0.78),
    new THREE.Vector2(0.27, 0.91),
    new THREE.Vector2(0.28, 1.02),
  ];

  const addCurioTeacupProp = (
    surfaceId: string,
    x: number,
    z: number,
    cupColor: string,
    plinthColor: string,
  ): void => {
    const curioGroup = new THREE.Group();
    curioGroup.position.set(x, 0, z);
    root.add(curioGroup);

    // Clean decorative pedestal, matching back cup half, inner cup disc & curved golden handle!
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.38, 0.62, 12), [x, 0.31, z]), color: plinthColor },
      { geometry: transformGeometry(new THREE.LatheGeometry(curioCupStaticProfile, 12, Math.PI * 0.5, Math.PI), [x, 0, z]), color: cupColor },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 12), [x, 1.0, z]), color: '#FFFDF7' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.11, 0.024, 6, 12), [x + 0.28, 0.85, z]), color: '#F2C75C' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.275, 0.018, 6, 16), [x, 1.02, z], [Math.PI / 2, 0, 0]), color: '#F2C75C' },
    );

    // Left UV half [0..0.5]: generous open porcelain saucer ring (starts outside cup base -> 100% reachable!)
    const saucerGeo = makePolarWashableDisc(
      new THREE.RingGeometry(0.24, 0.44, 20).rotateX(-Math.PI / 2),
      0.24,
      0.44,
      'xz',
    );
    saucerGeo.translate(0, 0.65, 0);
    const sUv1 = saucerGeo.getAttribute('uv1');
    for (let i = 0; i < sUv1.count; i += 1) {
      sUv1.setXY(i, sUv1.getX(i) * 0.5, sUv1.getY(i));
    }

    // Right UV half [0.5..1.0]: 180-deg room-facing (+Z) sculpted rounded porcelain teacup bowl (zero flat bottom cap!)
    const bowlGeo = new THREE.LatheGeometry(curioCupWashableProfile, 16, -Math.PI * 0.5, Math.PI);
    ensureWashUv1(bowlGeo);
    const bUv1 = bowlGeo.getAttribute('uv1');
    for (let i = 0; i < bUv1.count; i += 1) {
      bUv1.setXY(i, 0.5 + bUv1.getX(i) * 0.5, bUv1.getY(i));
    }

    registerWashable(
      surfaceId,
      mergeStaticGeometries([saucerGeo, bowlGeo]),
      curioGroup,
      {
        color: cupColor,
        map: textures.ceramicGlaze,
        roughness: 0.32,
      },
      0.7,
    );
  };

  addCurioTeacupProp('orchard:curio_waterfall', 0.2, -4.35, '#F9CED8', '#CFC4B0');
  addCurioTeacupProp('orchard:curio_millwall', -1.85, -2.55, '#FDE7A6', '#A77442');
  addCurioTeacupProp('orchard:curio_arbour', 6.85, -1.65, '#DAC9F2', '#DDD1BC');

  // 3 Crooked Brass Bram AI Relays with bright yellow Sticky Notes (`note:orchard_*`)!
  const stickyNoteAnchors: ReadonlyArray<{ readonly id: string; readonly label: string; readonly x: number; readonly z: number }> = [
    { id: 'note:orchard_mill', label: "Read Bram's Mill Sticky-Note", x: -2.25, z: -1.15 },
    { id: 'note:orchard_bridge', label: "Read Bram's Bridge Sticky-Note", x: -1.85, z: 3.15 },
    { id: 'note:orchard_anniversary', label: "Read Bram's Orchard Sticky-Note", x: 6.45, z: 2.35 },
  ];
  for (const note of stickyNoteAnchors) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.07, 1.05, 8), [note.x, 0.52, note.z]), color: '#A77442' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 0.32, 0.08), [note.x, 1.05, note.z + 0.04], [0, 0, 0.08]), color: '#FFF08A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 8, 6), [note.x + 0.1, 1.28, note.z]), color: '#E0AF4E' },
    );
  }

  // Merge ALL static Orchard decor into 1 draw call!
  const staticDecorMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticDecorParts)), decorMat);
  staticDecorMesh.castShadow = true;
  staticDecorMesh.receiveShadow = true;
  root.add(staticDecorMesh);

  // -------------------------------------------------------------------------
  // 3. Creatures #2–4 in Sunmallow Orchard (Washable when grimy, hidden once rescued!)
  // -------------------------------------------------------------------------
  interface OrchardCreatureSlot {
    readonly id: CreatureId;
    readonly anchor: THREE.Vector3;
    readonly rig: WashableCreatureRig;
    rescued: boolean;
  }
  const creatureSpecs: ReadonlyArray<{ readonly id: CreatureId; readonly anchor: THREE.Vector3 }> = [
    { id: 'speckled_hen', anchor: new THREE.Vector3(-2.65, 0, 0.65) },
    { id: 'hedge_piglet', anchor: new THREE.Vector3(2.85, 0, -0.75) },
    { id: 'orchard_bunny', anchor: new THREE.Vector3(2.55, 0, 1.95) },
  ];
  const creatures = new Map<CreatureId, OrchardCreatureSlot>();
  for (const spec of creatureSpecs) {
    const rig = createWashableCreature(spec.id, textures);
    rig.root.position.copy(spec.anchor);
    rig.setState(false, 0);
    root.add(rig.root);
    creatures.set(spec.id, {
      id: spec.id,
      anchor: spec.anchor,
      rig,
      rescued: false,
    });
  }

  // -------------------------------------------------------------------------
  // 4. Collision Bounds, Obstacles, Spawns & Interactive POIs
  // -------------------------------------------------------------------------
  const roomBounds = { minX: -8.35, maxX: 8.35, minZ: -5.3, maxZ: 6.15 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'waterwheel_mill', minX: -6.35, maxX: -2.4, minZ: -6.0, maxZ: -3.1 },
    { id: 'cider_press', minX: -6.35, maxX: -4.35, minZ: -0.35, maxZ: 1.25 },
    { id: 'picnic_gazebo', minX: 4.35, maxX: 6.35, minZ: -0.2, maxZ: 1.4 },
  ];

  const pois: KitchenPoi[] = [
    {
      kind: 'orchard_to_yard',
      label: 'Return to Farmstead Yard',
      position: new THREE.Vector3(-7.75, 0.9, 2.0),
      radius: 1.9,
      targetId: 'farmstead_yard',
    },
    {
      kind: 'orchard_bridge_shortcut',
      label: 'Cross Old Stone Bridge Shortcut to Farmstead',
      position: new THREE.Vector3(0.2, 0.5, 2.2),
      radius: 1.85,
      targetId: 'farmstead_yard',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Foam Bridge',
      position: new THREE.Vector3(0.2, 0.8, -2.55),
      radius: 1.85,
      targetId: 'shrine_foam_bridge',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Three Kettles',
      position: new THREE.Vector3(7.0, 0.9, -4.15),
      radius: 1.95,
      targetId: 'shrine_three_kettles',
    },
    ...ORCHARD_BED_LAYOUT.map((b) => ({
      kind: 'yard_bed' as const,
      label: 'Orchard Raised Bed',
      position: new THREE.Vector3(b.x, 0.3, b.z),
      radius: 1.6,
      targetId: b.bedId,
    })),
    ...stickyNoteAnchors.map((n) => ({
      kind: 'sticky_note' as const,
      label: n.label,
      position: new THREE.Vector3(n.x, 1.0, n.z),
      radius: 1.65,
      targetId: n.id,
    })),
  ];

  const spawnFromYard = new THREE.Vector3(-6.45, 0, 2.0);
  const spawnFromYardYaw = Math.PI * 0.5;
  const spawnFromBridge = new THREE.Vector3(0.2, 0, 3.6);
  const spawnFromBridgeYaw = Math.PI;
  const spawnFromShrine2 = new THREE.Vector3(0.2, 0, -1.25);
  const spawnFromShrine2Yaw = 0;
  const spawnFromShrine3 = new THREE.Vector3(6.8, 0, -2.65);
  const spawnFromShrine3Yaw = 0;

  let elapsed = 0;

  return {
    root,
    surfaces,
    washableMeshes,
    obstacles,
    roomBounds,
    pois,
    farmBeds,
    spawnFromYard,
    spawnFromYardYaw,
    spawnFromBridge,
    spawnFromBridgeYaw,
    spawnFromShrine2,
    spawnFromShrine2Yaw,
    spawnFromShrine3,
    spawnFromShrine3Yaw,
    getCreatureWashMeshes(): THREE.Object3D[] {
      const list: THREE.Object3D[] = [];
      for (const slot of creatures.values()) {
        if (!slot.rescued) {
          list.push(slot.rig.washTargetMesh);
        }
      }
      return list;
    },
    syncFarmBeds(beds: readonly FarmBedState[]): void {
      syncFarmBedVisuals(farmBeds, beds);
    },
    syncCreature(creatureId: CreatureId, state: CreatureState): void {
      const slot = creatures.get(creatureId);
      if (!slot) return;
      slot.rescued = state.rescued;
      slot.rig.setState(state.rescued, state.washProgress);
      // Once rescued, the happy animal trots home to Farmstead Yard!
      slot.rig.root.visible = !state.rescued;
    },
    getCreatureWorldPosition(creatureId: CreatureId, out: THREE.Vector3): THREE.Vector3 | null {
      const slot = creatures.get(creatureId);
      if (!slot || slot.rescued) return null;
      return slot.rig.getWorldPosition(out);
    },
    triggerSurfaceBounce(surfaceId: string): void {
      const entry = surfaces.get(surfaceId);
      if (entry && !surfaceId.startsWith('orchard:bed_') && surfaceId !== 'orchard:old_stone_bridge') {
        entry.bounceTimer = 0.65;
      }
    },
    findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean {
      const entry = surfaces.get(surfaceId);
      if (!entry) return false;
      const dirtyUv = uvOverride ?? entry.handle.findDirtyUvCenter();
      if (!dirtyUv) return false;
      if (findWorldPointForWashUv(entry.mesh, dirtyUv.u, dirtyUv.v, out)) {
        return true;
      }
      out.copy(entry.worldCenter);
      return true;
    },
    reuploadAllMasksToGpu(): void {
      for (const entry of surfaces.values()) {
        entry.handle.reuploadToGpu();
      }
    },
    update(dtSec, marenPos, reducedMotion, onCreatureBurst): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      for (const entry of surfaces.values()) {
        entry.handle.update(dt);
        if (entry.bounceTimer > 0) {
          entry.bounceTimer = Math.max(0, entry.bounceTimer - dt);
          const p = 1 - entry.bounceTimer / 0.65;
          const amp = reducedMotion ? 0.02 : 0.085;
          entry.propGroup.position.y = entry.baseY + Math.max(0, Math.sin(p * Math.PI * 2) * (1 - p) * amp);
          if (entry.bounceTimer <= 0) entry.propGroup.position.y = entry.baseY;
        }
      }

      // Spin Waterwheel & fill aqueduct once Waterwheel Mill is spotless!
      const millEntry = surfaces.get('orchard:waterwheel_mill');
      const millClean = millEntry ? millEntry.handle.getCleanRatio() >= 0.95 : false;
      millAqueductWater.visible = millClean;
      if (millClean) {
        millWheelGroup.rotation.z -= dt * 1.45 * m;
      }

      // Show hovering golden bumblebees around Honeybee Pergola once clean!
      const pergolaEntry = surfaces.get('orchard:honeybee_pergola');
      const pergolaClean = pergolaEntry ? pergolaEntry.handle.getCleanRatio() >= 0.95 : false;
      beeOrbitGroup.visible = pergolaClean;
      if (pergolaClean) {
        for (let i = 0; i < beeMeshes.length; i += 1) {
          const a = elapsed * (1.35 + i * 0.18) + i * 1.25;
          const r = 0.85 + (i % 2) * 0.35;
          beeMeshes[i].position.set(
            Math.cos(a) * r,
            Math.sin(elapsed * 3.2 + i) * 0.24 * m,
            Math.sin(a) * (r * 0.72),
          );
          beeMeshes[i].rotation.y = -a;
        }
      }

      // Light warm bridge lanterns once Old Stone Bridge shortcut is spotless!
      const bridgeEntry = surfaces.get('orchard:old_stone_bridge');
      bridgeLanterns.visible = bridgeEntry ? bridgeEntry.handle.getCleanRatio() >= 0.95 : false;

      // Animate Orchard terrace crops!
      animateFarmBedVisuals(farmBeds, elapsed, m);

      // Update grimy orchard creatures waiting to be washed!
      for (const slot of creatures.values()) {
        if (!slot.rescued) {
          slot.rig.update(dt, slot.anchor, marenPos, reducedMotion, onCreatureBurst);
        }
      }
    },
    dispose(): void {
      for (const entry of surfaces.values()) entry.handle.dispose();
      surfaces.clear();
      for (const slot of creatures.values()) slot.rig.dispose();
      creatures.clear();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
