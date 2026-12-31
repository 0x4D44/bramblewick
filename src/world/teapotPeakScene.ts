import * as THREE from 'three';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  GrimeType,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { TEAPOT_PEAK_SURFACES } from '../data/peak';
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
  applyWarmVertexAo,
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

export const PEAK_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#D6EAF8',
  fogHex: '#E9F3FB',
  fogDensity: 0.005,
  baseDist: 5.9,
  defaultPitch: 0.42,
  defaultYaw: 0.16,
  clampMinX: -10.6,
  clampMaxX: 10.6,
  clampMinZ: -3.0, // Strictly south of Summit Test Kitchen & Wool Windmill
  clampMaxZ: 11.6,
  clampMaxY: 6.8,
  noGoBoxes: [
    // Never clip inside the Summit Test Kitchen / Giant Sunday Roast 2.0 dais or Wool Windmill!
    { minX: -2.9, maxX: 2.9, minZ: -8.0, maxZ: -2.1, pushOutZ: -2.1 },
    { minX: -7.8, maxX: -3.4, minZ: -7.8, maxZ: -2.1, pushOutZ: -2.1 },
  ],
};

export const DEFAULT_PEAK_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = Object.fromEntries(
  TEAPOT_PEAK_SURFACES.map((def) => [
    def.surfaceId,
    {
      displayName: def.displayName,
      maskTier: def.maskTier,
      grimeType: def.grimeType,
      material: def.material ?? 'stone',
    },
  ]),
);

const PEAK_BED_LAYOUT: ReadonlyArray<{
  readonly bedId: string;
  readonly surfaceId: string;
  readonly x: number;
  readonly z: number;
}> = [
  { bedId: 'bed:peak_west', surfaceId: 'peak:bed_west', x: -2.85, z: 2.85 },
  { bedId: 'bed:peak_east', surfaceId: 'peak:bed_east', x: 2.85, z: 2.85 },
];

export interface TeapotPeakBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly farmBeds: ReadonlyMap<string, SharedFarmBedVisual>;
  readonly spawnDefault: THREE.Vector3;
  readonly spawnDefaultYaw: number;
  readonly spawnFromShrine10: THREE.Vector3;
  readonly spawnFromShrine11: THREE.Vector3;
  readonly spawnFromShrine12: THREE.Vector3;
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
 * Builds Stage 3D Region 4: Teapot Peak, Cloud Bakery & 3-Phase Sunday Roast 2.0 Climax!
 * - Sunlit highland heather plateau floating above puffy cream clouds
 * - All 13 exact washable Stage 3D surfaces (100% reachable, zero occlusion!)
 * - Spinning Wool Windmills, Highland Bell-Arch, Alpine Tea-Terrace + 2 alpine beds,
 *   Cloud Bakery Hearth, Mountain Cable-Car shortcut, 3 sculpted Curio Teacups, 3 Sticky Notes,
 *   Creatures #13–16, Shrines 10–12 portals, AND Bram's Summit Test Kitchen featuring the
 *   giant 3-Phase Animated Sunday Roast 2.0 Cauldron (pops a cute blooming daisy pot on top when calmed!).
 */
export function buildTeapotPeakScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): TeapotPeakBuild {
  const root = new THREE.Group();
  root.name = 'TeapotPeak';

  const overrideMap = new Map<string, KitchenSurfaceConfigOverride>();
  if (overrides) for (const o of overrides) overrideMap.set(o.surfaceId, o);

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

  const getSpec = (surfaceId: string) => {
    const base = DEFAULT_PEAK_SURFACE_SPECS[surfaceId];
    const ov = overrideMap.get(surfaceId);
    return {
      displayName: ov?.displayName ?? base.displayName,
      maskTier: ov?.maskTier ?? base.maskTier,
      grimeType: ov?.grimeType ?? base.grimeType,
      material: ov?.material ?? base.material,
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
    if (geometry.boundingBox) geometry.boundingBox.getCenter(worldCenter);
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

  // Unified OpaquePBR materials (0 new WebGL shader programs!)
  const highlandFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D8DEC8',
      map: textures.meadowGrass,
      vertexColors: true,
      roughness: 0.9,
    }),
  );
  const cobbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F2EAE0',
      map: textures.cobbleStone,
      vertexColors: true,
      roughness: 0.82,
    }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.66,
    }),
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.hammeredCopper,
      vertexColors: true,
      metalness: 0.74,
      roughness: 0.26,
    }),
  );
  const glowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFE588',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#FF9E2C',
      emissiveIntensity: 0.85,
      roughness: 0.24,
    }),
  );

  const staticDecorParts: ColoredGeoPart[] = [];
  const pathGeos: THREE.BufferGeometry[] = [];

  // -------------------------------------------------------------------------
  // 1. Sunlit Highland Heather Plateau, Puffy Cloud Ring & Cobble Summit Paths
  // -------------------------------------------------------------------------
  const plateauGeo = ensureVertexColors(new THREE.CircleGeometry(19.5, 44));
  plateauGeo.rotateX(-Math.PI / 2);
  const plateauMesh = new THREE.Mesh(trackGeo(plateauGeo), highlandFloorMat);
  plateauMesh.receiveShadow = true;
  root.add(plateauMesh);

  const pushPath = (w: number, d: number, x: number, z: number): void => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * (w / 2.2), uv.getY(i) * (d / 2.2));
    }
    g.translate(x, 0.015, z);
    pathGeos.push(g);
  };
  pushPath(15.0, 1.9, 0, 1.0);
  pushPath(2.4, 8.8, 0, 0.2);
  const pathsMesh = new THREE.Mesh(trackGeo(mergeStaticGeometries(pathGeos)), cobbleMat);
  pathsMesh.receiveShadow = true;
  root.add(pathsMesh);

  // Puffy painted-clay summit clouds & blooming heather tufts STRICTLY OUTSIDE camera orbit ring!
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    const r = 13.8 + (i % 2) * 1.4;
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.SphereGeometry(1.65, 10, 8), [Math.cos(a) * r, -0.35, Math.sin(a) * r], [0, 0, 0], [1.35, 0.65, 1.15]), color: '#FAF8F4' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.68, 0), [Math.cos(a + 0.15) * 11.2, 0.35, Math.sin(a + 0.15) * 11.2]), color: i % 2 === 0 ? '#B78ECE' : '#9B75B5' },
    );
  }

  // Shrine 10, 11, 12 sunlit highland threshold portals!
  // Shrine 10 (Four Winds) - West Alpine Pinwheel Arch
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 1.05, 0.36), [-7.55, 0.52, 3.05]), color: '#E8E0D4' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 1.05, 0.36), [-7.55, 0.52, 4.65]), color: '#E8E0D4' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-7.55, 1.16, 3.05]), color: '#9BDDF5' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-7.55, 1.16, 4.65]), color: '#9BDDF5' },
  );
  // Shrine 11 (Prism Arch) - South-East Rainbow Stepping Portal
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.58, 0.66, 0.14, 12), [6.4, 0.07, 3.95]), color: '#F3EAF8' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.32, 0.9, 0.32), [5.65, 0.45, 3.95]), color: '#F5B8E6' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.32, 0.9, 0.32), [7.15, 0.45, 3.95]), color: '#9CE8E0' },
  );
  // Shrine 12 (Grand Kettle Capstone) - North-East Golden Arch
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.4, 1.25, 0.4), [6.75, 0.62, -3.55]), color: '#DF8E56' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.4, 1.25, 0.4), [8.15, 0.62, -3.55]), color: '#DF8E56' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 8, 8), [6.75, 1.38, -3.55]), color: '#FFE066' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 8, 8), [8.15, 1.38, -3.55]), color: '#FFE066' },
  );

  // -------------------------------------------------------------------------
  // 2. ALL 13 EXACT STAGE 3D WASHABLE SURFACES (100% REACHABLE!)
  // -------------------------------------------------------------------------

  // 1. `peak:alpine_terrace` (medium 64×64, stone, roast_grime) — South-Center Sunlit Alpine Tea-Terrace!
  {
    const terraceGroup = new THREE.Group();
    terraceGroup.position.set(0.0, 0, 4.65);
    root.add(terraceGroup);

    const terraceGeo = new THREE.PlaneGeometry(2.85, 1.75, 1, 1);
    terraceGeo.rotateX(-Math.PI / 2);
    terraceGeo.translate(0, 0.08, 0);
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(3.05, 0.14, 1.95), [0.0, 0.01, 4.65]), color: '#DFD6C8' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.28, 0.56, 10), [0.0, 0.34, 4.65]), color: '#A77442' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 12), [0.0, 0.64, 4.65]), color: '#F5EAD6' },
    );

    registerWashable('peak:alpine_terrace', terraceGeo, terraceGroup, {
      color: '#F2EAE0',
      map: textures.cobbleStone,
      roughness: 0.8,
    }, 1.5);
  }

  // 2. `peak:wool_windmills` (hero 128×128, wood, roast_grime) — North-West Spinning Highland Wool Windmill!
  const windmillBlades = new THREE.Group();
  windmillBlades.position.set(-5.45, 2.75, -3.12);
  root.add(windmillBlades);
  {
    const bladeParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.SphereGeometry(0.24, 10, 8), [0, 0, 0]), color: '#E0AF4E' },
    ];
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2;
      bladeParts.push(
        { geometry: transformGeometry(new THREE.BoxGeometry(0.14, 1.65, 0.06), [Math.cos(a) * 0.88, Math.sin(a) * 0.88, 0], [0, 0, a - Math.PI / 2]), color: '#A77442' },
        { geometry: transformGeometry(new THREE.BoxGeometry(0.46, 1.25, 0.04), [Math.cos(a) * 0.96, Math.sin(a) * 0.96, 0.03], [0, 0, a - Math.PI / 2]), color: '#FFF7EA' },
      );
    }
    windmillBlades.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(bladeParts)), decorMat));
  }

  {
    const millGroup = new THREE.Group();
    millGroup.position.set(-5.45, 0, -4.35);
    root.add(millGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(1.15, 1.55, 3.25, 12, 1, false, Math.PI * 0.5, Math.PI), [-5.45, 1.62, -4.35]), color: '#F5ECDC' },
      { geometry: transformGeometry(new THREE.ConeGeometry(1.55, 1.35, 12), [-5.45, 3.85, -4.35]), color: '#8A6CA8' },
    );

    const millFront = new THREE.CylinderGeometry(1.18, 1.58, 3.2, 18, 1, true, -Math.PI * 0.5, Math.PI);
    millFront.translate(0, 1.62, 0);
    registerWashable('peak:wool_windmills', millFront, millGroup, {
      color: '#F5E7CE',
      map: textures.butcherBlock,
      roughness: 0.72,
      castShadow: true,
    }, 1.9);
  }

  // 3. `peak:bell_arch` (medium 64×64, stone, royal_crust) — North-East Highland Bell-Arch!
  {
    const archGroup = new THREE.Group();
    archGroup.position.set(4.55, 0, -3.55);
    root.add(archGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(0.45, 2.55, 0.45), [3.45, 1.28, -3.55]), color: '#E2DACF' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.45, 2.55, 0.45), [5.65, 1.28, -3.55]), color: '#E2DACF' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.75, 0.34, 0.55), [4.55, 2.55, -3.55]), color: '#D6CCB8' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.32, 0.48, 10), [4.55, 2.05, -3.55]), color: '#F4C954' },
    );

    const archFace = new THREE.PlaneGeometry(1.85, 1.75, 1, 1);
    archFace.translate(0, 1.05, 0.24);
    registerWashable('peak:bell_arch', archFace, archGroup, {
      color: '#EFE8DD',
      map: textures.cobbleStone,
      roughness: 0.78,
    }, 1.4);
  }

  // 4. `peak:cable_car` (medium 64×64, wood, royal_crust) — West Mountain Cable-Car Shortcut Cabin!
  {
    const carGroup = new THREE.Group();
    carGroup.position.set(-6.45, 0, 0.55);
    root.add(carGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.75, 2.05, 2.05), [-6.6, 1.12, 0.55]), color: '#D95E52' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.85, 0.22, 2.15), [-6.6, 2.2, 0.55]), color: '#FFF6E8' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 8), [-6.6, 2.65, 0.55]), color: '#E0AF4E' },
    );

    const carFace = new THREE.PlaneGeometry(1.92, 1.82, 1, 1);
    carFace.rotateY(Math.PI / 2);
    carFace.translate(0.76, 1.08, 0);
    registerWashable('peak:cable_car', carFace, carGroup, {
      color: '#F5C4B8',
      map: textures.butcherBlock,
      roughness: 0.68,
    }, 1.4);
  }

  // 5–6. `peak:bed_west` & `peak:bed_east` — 2 Alpine Raised Farm Beds (Beds #11 & #12!)
  const farmBeds = new Map<string, SharedFarmBedVisual>();
  for (const bedDef of PEAK_BED_LAYOUT) {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(bedDef.x, 0, bedDef.z);
    root.add(bedGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z - 0.58]), color: '#9D7B64' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z + 0.58]), color: '#9D7B64' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x - 0.82, 0.14, bedDef.z]), color: '#8C6C56' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x + 0.82, 0.14, bedDef.z]), color: '#8C6C56' },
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

    const { cropMeshes, boostGlowMesh } = buildCropVisualMeshes(decorMat, glowMat, trackGeo);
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

  // 7–9. Three Washable Alpine Porcelain Curio Teacups (Curios #10–12 -> 100% camera-reachable!)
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

  const addPeakCurio = (surfaceId: string, x: number, z: number, cupColor: string, plinthColor: string): void => {
    const curioGroup = new THREE.Group();
    curioGroup.position.set(x, 0, z);
    root.add(curioGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.38, 0.62, 12), [x, 0.31, z]), color: plinthColor },
      { geometry: transformGeometry(new THREE.LatheGeometry(curioCupStaticProfile, 12, Math.PI * 0.5, Math.PI), [x, 0, z]), color: cupColor },
      // Clean porcelain inner rim & underside base disc (keeps washable profile 100% outward-facing!)
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 12), [x, 1.0, z]), color: '#FFFDF7' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.11, 0.024, 6, 12), [x + 0.28, 0.85, z]), color: '#F2C75C' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.275, 0.018, 6, 16), [x, 1.02, z], [Math.PI / 2, 0, 0]), color: '#F2C75C' },
    );

    const saucerGeo = makePolarWashableDisc(
      new THREE.RingGeometry(0.24, 0.44, 20).rotateX(-Math.PI / 2),
      0.24,
      0.44,
      'xz',
    );
    saucerGeo.translate(0, 0.65, 0);
    const sUv1 = saucerGeo.getAttribute('uv1');
    for (let i = 0; i < sUv1.count; i += 1) sUv1.setXY(i, sUv1.getX(i) * 0.5, sUv1.getY(i));

    const bowlGeo = new THREE.LatheGeometry(curioCupWashableProfile, 16, -Math.PI * 0.5, Math.PI);
    ensureWashUv1(bowlGeo);
    const bUv1 = bowlGeo.getAttribute('uv1');
    for (let i = 0; i < bUv1.count; i += 1) bUv1.setXY(i, 0.5 + bUv1.getX(i) * 0.5, bUv1.getY(i));

    registerWashable(surfaceId, mergeStaticGeometries([saucerGeo, bowlGeo]), curioGroup, {
      color: cupColor,
      map: textures.ceramicGlaze,
      roughness: 0.32,
    }, 0.7);
  };

  addPeakCurio('peak:curio_cairn', -5.15, 4.15, '#DFB6E8', '#D8D0C4');
  addPeakCurio('peak:curio_windmill', -3.35, -2.55, '#EAF6FF', '#A77442');
  addPeakCurio('peak:curio_summit', 6.45, -1.35, '#F5D6FF', '#E5DAC8');

  // 10. `peak:bakery_hearth` (medium 64×64, stone, baked_crust) — East Cloud Bakery Hearth Oven!
  {
    const hearthGroup = new THREE.Group();
    hearthGroup.position.set(5.35, 0, 1.05);
    root.add(hearthGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.75, 1.65, 1.55), [5.5, 0.82, 1.05]), color: '#E8DFD2' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.28, 0.34, 1.1, 10), [5.5, 2.15, 1.05]), color: '#C96B47' },
    );

    const hearthFace = new THREE.PlaneGeometry(1.45, 1.48, 1, 1);
    hearthFace.rotateY(-Math.PI / 2);
    hearthFace.translate(-0.74, 0.84, 0);
    registerWashable('peak:bakery_hearth', hearthFace, hearthGroup, {
      color: '#EFE5D6',
      map: textures.cobbleStone,
      roughness: 0.82,
    }, 1.3);
  }

  // -------------------------------------------------------------------------
  // 11–13. THE 3-PHASE JOYFUL CLIMAX: BRAM'S SUMMIT TEST KITCHEN & GIANT SUNDAY ROAST 2.0!
  // -------------------------------------------------------------------------
  const roastSummitGroup = new THREE.Group();
  roastSummitGroup.position.set(0, 0, -4.35);
  root.add(roastSummitGroup);

  staticDecorParts.push(
    // Stone Summit Test Kitchen dais & crooked oversized brass antennae framing Sunday Roast 2.0!
    { geometry: transformGeometry(new THREE.CylinderGeometry(2.55, 2.8, 0.24, 20), [0, 0.12, -4.35]), color: '#E8DFD2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.04, 0.05, 1.15, 8), [-0.85, 3.35, -4.35], [0, 0, 0.35]), color: '#E0AF4E' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-1.15, 3.85, -4.35]), color: '#FFE066' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.04, 0.05, 1.25, 8), [0.85, 3.4, -4.35], [0, 0, -0.35]), color: '#E0AF4E' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [1.18, 3.92, -4.35]), color: '#FFE066' },
  );

  // Phase 1: `peak:roast_mist_vents` — Twin front brass vent manifold plate!
  {
    const ventsGroup = new THREE.Group();
    ventsGroup.position.set(0, 0.24, 1.48);
    roastSummitGroup.add(ventsGroup);

    const ventsParts: WashableSubPart[] = buildVisibleBoxParts({
      width: 2.85,
      height: 0.72,
      depth: 0.42,
      offsetY: 0.36,
      faces: { pz: true, py: true, px: false, nx: false, nz: false, ny: false },
      uvScale: 1.0,
    });
    registerWashable('peak:roast_mist_vents', mergeWashableParts(ventsParts), ventsGroup, {
      color: '#E09A58',
      map: textures.hammeredCopper,
      metalness: 0.72,
      roughness: 0.28,
    }, 1.5);
  }

  // Phase 2: `peak:roast_royal_shell` (hero 128×128, Royal Crust) — Giant Copper Cauldron Belly!
  // Starts cleanly above `peak:roast_mist_vents` top rim (y_local = 0.66) with ZERO bottom-cap UV!
  {
    const shellGroup = new THREE.Group();
    shellGroup.position.set(0, 0.35, 0);
    roastSummitGroup.add(shellGroup);

    const bellyBaseProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.25, 0.05),
      new THREE.Vector2(1.53, 0.66),
    ];
    const bellyWashableProfile = [
      new THREE.Vector2(1.53, 0.66),
      new THREE.Vector2(1.55, 0.96),
      new THREE.Vector2(1.5, 1.3),
      new THREE.Vector2(1.42, 1.56),
      new THREE.Vector2(1.25, 1.75),
    ];
    const bellyFront = applyWarmVertexAo(
      new THREE.LatheGeometry(bellyWashableProfile, 22, -Math.PI * 0.5, Math.PI),
      0.66,
      1.75,
      0.14,
    );
    registerWashable('peak:roast_royal_shell', bellyFront, shellGroup, {
      color: '#E38B52',
      map: textures.hammeredCopper,
      metalness: 0.74,
      roughness: 0.26,
      castShadow: true,
    }, 2.0);

    // Matching hammered-copper static lower skirt (behind mist vents) + back upper half + bevelled brass waist collar!
    shellGroup.add(
      new THREE.Mesh(
        trackGeo(
          mergeColoredGeometries([
            {
              geometry: applyWarmVertexAo(
                new THREE.LatheGeometry(bellyBaseProfile, 22),
                0.0,
                1.75,
                0.14,
              ),
              color: '#E38B52',
            },
            {
              geometry: applyWarmVertexAo(
                new THREE.LatheGeometry(bellyWashableProfile, 16, Math.PI * 0.5, Math.PI),
                0.66,
                1.75,
                0.14,
              ),
              color: '#E38B52',
            },
            {
              geometry: transformGeometry(new THREE.TorusGeometry(1.28, 0.065, 8, 24), [0, 1.74, 0], [Math.PI / 2, 0, 0]),
              color: '#F2C75C',
            },
          ]),
        ),
        copperMat,
      ),
    );
  }

  // Phase 3: `peak:roast_gravy_core` (hero 128×128, Royal Crust) — Upper Crown Lid & Dome!
  // Flat high top finial cap (y > 3.0m) lives on static copper lid so 100% of washable crown faces Maren!
  {
    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 2.1, 0);
    roastSummitGroup.add(coreGroup);

    const crownWashableProfile = [
      new THREE.Vector2(1.28, 0.0),
      new THREE.Vector2(1.36, 0.22),
      new THREE.Vector2(1.22, 0.54),
      new THREE.Vector2(0.98, 0.8),
      new THREE.Vector2(0.7, 0.96),
    ];
    const crownTopCapProfile = [
      new THREE.Vector2(0.7, 0.96),
      new THREE.Vector2(0.36, 1.03),
      new THREE.Vector2(0.0, 1.05),
    ];
    const crownFront = applyWarmVertexAo(
      new THREE.LatheGeometry(crownWashableProfile, 20, -Math.PI * 0.5, Math.PI),
      0.0,
      1.05,
      0.12,
    );
    registerWashable('peak:roast_gravy_core', crownFront, coreGroup, {
      color: '#F0B654',
      map: textures.hammeredCopper,
      metalness: 0.76,
      roughness: 0.24,
    }, 2.0);

    coreGroup.add(
      new THREE.Mesh(
        trackGeo(
          mergeColoredGeometries([
            {
              geometry: applyWarmVertexAo(
                new THREE.LatheGeometry(crownWashableProfile, 16, Math.PI * 0.5, Math.PI),
                0.0,
                1.05,
                0.12,
              ),
              color: '#F0B654',
            },
            {
              geometry: applyWarmVertexAo(
                new THREE.LatheGeometry(crownTopCapProfile, 18),
                0.0,
                1.05,
                0.12,
              ),
              color: '#F0B654',
            },
          ]),
        ),
        copperMat,
      ),
    );
  }

  // Peaceful blooming daisy pot perched proudly atop Sunday Roast 2.0 once all 3 climax phases are spotless!
  const summitDaisyPot = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.24, 0.38, 12), [0, 3.35, 0]), color: '#CC6B47' },
        { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.32, 1), [0, 3.68, 0]), color: '#6FB45E' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.18, 0.18, 0.04, 10), [0, 4.02, 0]), color: '#FFFDF5' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.09, 8, 8), [0, 4.06, 0]), color: '#F8C940' },
      ]),
    ),
    decorMat,
  );
  summitDaisyPot.visible = false;
  roastSummitGroup.add(summitDaisyPot);

  // 3 Bram Sticky Note Relays (`note:peak_*`)!
  const stickyNoteAnchors: ReadonlyArray<{ readonly id: string; readonly label: string; readonly x: number; readonly z: number }> = [
    { id: 'note:peak_windmills', label: "Read Bram's Windmill Sticky-Note", x: -3.25, z: -0.95 },
    { id: 'note:peak_prism', label: "Read Bram's Prism Sticky-Note", x: 3.15, z: -1.15 },
    { id: 'note:peak_soup', label: "Read Bram's Honest Soup Note", x: 1.95, z: 4.15 },
  ];
  for (const note of stickyNoteAnchors) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.07, 1.05, 8), [note.x, 0.52, note.z]), color: '#8C623D' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 0.32, 0.08), [note.x, 1.05, note.z + 0.04], [0, 0, -0.06]), color: '#FFF08A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 8, 6), [note.x + 0.1, 1.28, note.z]), color: '#E0AF4E' },
    );
  }

  // Merge ALL static Peak props into 1 draw call!
  const staticDecorMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticDecorParts)), decorMat);
  staticDecorMesh.castShadow = true;
  staticDecorMesh.receiveShadow = true;
  root.add(staticDecorMesh);

  // -------------------------------------------------------------------------
  // 3. Creatures #13–16 on Teapot Peak (Washable when grimy, hidden once rescued!)
  // -------------------------------------------------------------------------
  interface PeakCreatureSlot {
    readonly id: CreatureId;
    readonly anchor: THREE.Vector3;
    readonly rig: WashableCreatureRig;
    rescued: boolean;
  }
  const creatureSpecs: ReadonlyArray<{ readonly id: CreatureId; readonly anchor: THREE.Vector3 }> = [
    { id: 'highland_calf', anchor: new THREE.Vector3(-2.65, 0, 0.25) },
    { id: 'mountain_goat', anchor: new THREE.Vector3(2.85, 0, 0.35) },
    { id: 'pine_marten', anchor: new THREE.Vector3(-3.85, 0, 4.15) },
    { id: 'meadow_skylark', anchor: new THREE.Vector3(3.85, 0, 4.25) },
  ];
  const creatures = new Map<CreatureId, PeakCreatureSlot>();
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
  const roomBounds = { minX: -8.35, maxX: 8.35, minZ: -5.0, maxZ: 6.0 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'roast_summit', minX: -2.4, maxX: 2.4, minZ: -6.8, maxZ: -2.35 },
    { id: 'wool_windmills', minX: -7.1, maxX: -3.8, minZ: -6.0, maxZ: -2.75 },
    { id: 'cable_car', minX: -7.6, maxX: -5.6, minZ: -0.6, maxZ: 1.65 },
    { id: 'bakery_hearth', minX: 4.58, maxX: 6.42, minZ: 0.25, maxZ: 1.85 },
    // Stage 4 polish (#119/#120): collider for Alpine Tea-Terrace pedestal at (0, 4.65)
    { id: 'alpine_tea_table', minX: -0.56, maxX: 0.56, minZ: 4.09, maxZ: 5.21 },
  ];

  const pois: KitchenPoi[] = [
    {
      kind: 'peak_cablecar_shortcut',
      label: 'Ride Mountain Cable-Car to Farmstead Yard',
      position: new THREE.Vector3(-5.25, 0.9, 0.55),
      radius: 1.9,
      targetId: 'farmstead_yard',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Four Winds',
      position: new THREE.Vector3(-7.25, 0.8, 3.85),
      radius: 1.9,
      targetId: 'shrine_four_winds',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Prism Arch',
      position: new THREE.Vector3(6.4, 0.7, 3.95),
      radius: 1.9,
      targetId: 'shrine_prism_arch',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Grand Kettle',
      position: new THREE.Vector3(7.45, 0.8, -3.4),
      radius: 1.95,
      targetId: 'shrine_grand_kettle',
    },
    ...PEAK_BED_LAYOUT.map((b) => ({
      kind: 'yard_bed' as const,
      label: 'Alpine Raised Bed',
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

  const spawnDefault = new THREE.Vector3(0.0, 0, 1.25);
  const spawnDefaultYaw = Math.PI;
  const spawnFromShrine10 = new THREE.Vector3(-5.65, 0, 3.85);
  const spawnFromShrine11 = new THREE.Vector3(4.9, 0, 3.95);
  const spawnFromShrine12 = new THREE.Vector3(6.1, 0, -2.0);

  let elapsed = 0;

  return {
    root,
    surfaces,
    washableMeshes,
    obstacles,
    roomBounds,
    pois,
    farmBeds,
    spawnDefault,
    spawnDefaultYaw,
    spawnFromShrine10,
    spawnFromShrine11,
    spawnFromShrine12,
    getCreatureWashMeshes(): THREE.Object3D[] {
      const list: THREE.Object3D[] = [];
      for (const slot of creatures.values()) {
        if (!slot.rescued) list.push(slot.rig.washTargetMesh);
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
      slot.rig.root.visible = !state.rescued;
    },
    getCreatureWorldPosition(creatureId: CreatureId, out: THREE.Vector3): THREE.Vector3 | null {
      const slot = creatures.get(creatureId);
      if (!slot || slot.rescued) return null;
      return slot.rig.getWorldPosition(out);
    },
    triggerSurfaceBounce(surfaceId: string): void {
      const entry = surfaces.get(surfaceId);
      if (entry && !surfaceId.startsWith('peak:bed_') && surfaceId !== 'peak:alpine_terrace') {
        entry.bounceTimer = 0.65;
      }
    },
    findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean {
      const entry = surfaces.get(surfaceId);
      if (!entry) return false;
      const dirtyUv = uvOverride ?? entry.handle.findDirtyUvCenter();
      if (!dirtyUv) return false;
      if (findWorldPointForWashUv(entry.mesh, dirtyUv.u, dirtyUv.v, out)) return true;
      out.copy(entry.worldCenter);
      return true;
    },
    reuploadAllMasksToGpu(): void {
      for (const entry of surfaces.values()) entry.handle.reuploadToGpu();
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

      // Spin Wool Windmill blades briskly once spotless!
      const millClean = (surfaces.get('peak:wool_windmills')?.handle.getCleanRatio() ?? 0) >= 0.95;
      windmillBlades.rotation.z -= dt * (millClean ? 2.2 : 0.25) * m;

      // 3-Phase Climax Sunday Roast 2.0 playful bounce -> calms & blooms daisy pot once all 3 phases spotless!
      const p1 = (surfaces.get('peak:roast_mist_vents')?.handle.getCleanRatio() ?? 0) >= 0.95;
      const p2 = (surfaces.get('peak:roast_royal_shell')?.handle.getCleanRatio() ?? 0) >= 0.95;
      const p3 = (surfaces.get('peak:roast_gravy_core')?.handle.getCleanRatio() ?? 0) >= 0.95;
      const climaxCleaned = p1 && p2 && p3;
      summitDaisyPot.visible = climaxCleaned;
      roastSummitGroup.position.y = climaxCleaned || reducedMotion ? 0 : Math.abs(Math.sin(elapsed * 4.2)) * 0.14;

      animateFarmBedVisuals(farmBeds, elapsed, m);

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
