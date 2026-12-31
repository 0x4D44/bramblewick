import * as THREE from 'three';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  GrimeType,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { FARMSTEAD_YARD_SURFACES } from '../data/farmstead';
import type { KitchenTextureLibrary } from '../render/textures';
import { createWashableSurface } from '../render/washableMaterial';
import {
  createBarnabyCharacter,
  createBramCharacter,
  type BarnabyRig,
  type BramRig,
} from './characters';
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
} from './zoneTypes';

export type FarmBedVisual = SharedFarmBedVisual;

export interface FarmsteadYardBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly barnaby: BarnabyRig;
  readonly outdoorBram: BramRig;
  readonly spawnFromKitchen: THREE.Vector3;
  readonly spawnFromKitchenYaw: number;
  readonly spawnFromShrine: THREE.Vector3;
  readonly spawnFromShrineYaw: number;
  readonly farmBeds: ReadonlyMap<string, FarmBedVisual>;
  getActivePois(): readonly KitchenPoi[];
  syncFarmBeds(beds: readonly FarmBedState[]): void;
  syncFarmSpruceUps(unlockedIds: readonly string[]): void;
  syncRescuedCreature(creatureId: CreatureId, state: CreatureState): void;
  triggerCreaturePet(creatureId: CreatureId): boolean;
  getCreatureWorldPosition(creatureId: CreatureId, out: THREE.Vector3): THREE.Vector3 | null;
  setOrchardGateOpen(open: boolean): void;
  isOrchardGateOpen(): boolean;
  triggerSurfaceBounce(surfaceId: string): void;
  findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean;
  reuploadAllMasksToGpu(): void;
  update(
    dtSec: number,
    marenPos: THREE.Vector3,
    reducedMotion: boolean,
    onBarnabyBurst?: (pos: THREE.Vector3) => void,
  ): void;
  dispose(): void;
}

export const DEFAULT_YARD_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'yard:porch_steps': { displayName: 'Cottage Porch & Steps', maskTier: 'medium', grimeType: 'roast_grime', material: 'stone' },
  'yard:bed_nw': { displayName: 'North-West Raised Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'yard:bed_ne': { displayName: 'North-East Raised Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'yard:bed_sw': { displayName: 'South-West Raised Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'yard:bed_se': { displayName: 'South-East Raised Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'yard:outdoor_workbench': { displayName: "Bram's Outdoor Workbench", maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'yard:duck_pond_rim': { displayName: 'Duck Pond Stepping Stones', maskTier: 'medium', grimeType: 'roast_grime', material: 'stone' },
  'yard:orchard_gate': { displayName: 'Sticky-Glaze Orchard Gate', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
};

const BED_LAYOUT: ReadonlyArray<{
  readonly bedId: string;
  readonly surfaceId: string;
  readonly x: number;
  readonly z: number;
}> = [
  { bedId: 'bed:garden_nw', surfaceId: 'yard:bed_nw', x: -1.35, z: 0.65 },
  { bedId: 'bed:garden_ne', surfaceId: 'yard:bed_ne', x: 1.35, z: 0.65 },
  { bedId: 'bed:garden_sw', surfaceId: 'yard:bed_sw', x: -1.35, z: 3.05 },
  { bedId: 'bed:garden_se', surfaceId: 'yard:bed_se', x: 1.35, z: 3.05 },
];

/**
 * Builds the sunlit handmade-toy Bramblewick Farmstead Yard & Garden Field:
 * - Cottage exterior & Sage Dutch Door return portal
 * - 8 washable Stage 2 yard surfaces (all 100% reachable, including Sticky-Glaze Orchard Gate!)
 * - 4 raised garden beds with sculpted 3D sprouting/blooming/ripe Fizzberry & Honey-Turnip crops
 * - Duck Pond with bobbing wooden duckling & Lamb Meadow with Gravy Puffball -> Barnaby
 * - Bram's Outdoor Workbench & 2 unlockable Cosy Farm Spruce-Ups (flowerboxes + fairy lights)
 * Strictly shares unified OpaquePBR & WashableSurfaceMaterial programs (0 new shader programs!).
 */
export function buildFarmsteadYardScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): FarmsteadYardBuild {
  const root = new THREE.Group();
  root.name = 'FarmsteadYard';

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

  const canonicalMap = new Map(FARMSTEAD_YARD_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_YARD_SURFACE_SPECS[surfaceId];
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
    celebrationRadius = 0.85,
  ): KitchenSurfaceEntry => {
    const spec = getSpec(surfaceId);
    const handle = createWashableSurface({
      surfaceId,
      maskTier: spec.maskTier,
      grimeType: spec.grimeType,
      color: matOpts.color,
      map: matOpts.map ?? textures.whitePixel,
      bumpMap: null,
      roughness: matOpts.roughness ?? 0.72,
      metalness: matOpts.metalness ?? 0.03,
      vertexColors: true,
    });
    ensureWashUv1(geometry);
    ensureVertexColors(geometry);
    trackGeo(geometry);

    const mesh = new THREE.Mesh(geometry, handle.material);
    mesh.name = `washable:${surfaceId}`;
    mesh.userData.surfaceId = surfaceId;
    mesh.castShadow = matOpts.castShadow ?? false;
    mesh.receiveShadow = true;
    propGroup.add(mesh);

    propGroup.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(mesh);
    const worldCenter = new THREE.Vector3();
    box.getCenter(worldCenter);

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

  // Unified OpaquePBR materials (`map + vertexColors`, no bumpMap -> 0 extra WebGL programs!)
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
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
      color: '#F6EFE2',
      map: textures.plasterWall,
      vertexColors: true,
      roughness: 0.88,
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
      color: '#56B4C6',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.08,
    }),
  );
  const fairyGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#FFF3B0',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#FFCC4D',
      emissiveIntensity: 1.25,
      roughness: 0.25,
    }),
  );

  const staticDecorParts: ColoredGeoPart[] = [];
  const cobblePathGeos: THREE.BufferGeometry[] = [];

  // -------------------------------------------------------------------------
  // 1. Sunlit Meadow Island Ground & Cobble Garden Paths
  // -------------------------------------------------------------------------
  const meadowGeo = ensureVertexColors(new THREE.CircleGeometry(15.5, 42));
  meadowGeo.rotateX(-Math.PI / 2);
  const meadowMesh = new THREE.Mesh(trackGeo(meadowGeo), grassMat);
  meadowMesh.receiveShadow = true;
  root.add(meadowMesh);

  // Sparkling distant coastal ring around the diorama rim
  const seaRimGeo = ensureVertexColors(new THREE.RingGeometry(15.3, 28, 42));
  seaRimGeo.rotateX(-Math.PI / 2);
  const seaRim = new THREE.Mesh(trackGeo(seaRimGeo), waterMat);
  seaRim.position.y = -0.18;
  root.add(seaRim);

  // Sunlit cobble paths connecting Cottage Porch -> Raised Beds -> Duck Pond -> Orchard Gate
  const pushPath = (w: number, d: number, x: number, z: number): void => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * (w / 2.2), uv.getY(i) * (d / 2.2));
    }
    g.translate(x, 0.012, z);
    cobblePathGeos.push(g);
  };
  pushPath(2.2, 6.4, 0, 1.4); // Central spine from porch down through beds
  pushPath(10.8, 1.75, 1.2, 1.85); // East-West garden avenue toward Orchard Gate & Meadow
  pushPath(2.4, 2.2, -3.7, -1.8); // Terrace under Bram's Outdoor Workbench
  const pathsMesh = new THREE.Mesh(trackGeo(mergeStaticGeometries(cobblePathGeos)), cobbleMat);
  pathsMesh.receiveShadow = true;
  root.add(pathsMesh);

  // -------------------------------------------------------------------------
  // 2. Handmade Bramblewick Cottage Exterior (North) & Sage Dutch Door Portal
  // -------------------------------------------------------------------------
  const cottageBodyGeo = ensureVertexColors(new THREE.BoxGeometry(5.6, 3.2, 3.4));
  cottageBodyGeo.translate(0, 1.6, -5.65);
  const cottageBody = new THREE.Mesh(trackGeo(cottageBodyGeo), plasterMat);
  cottageBody.castShadow = true;
  cottageBody.receiveShadow = true;
  root.add(cottageBody);

  // Warm terracotta pitched roof, chimney, porch canopy, Sage Dutch Door, windows & perimeter fence + apple trees!
  staticDecorParts.push(
    // Chunky terracotta pitched roof eaves & ridge
    { geometry: transformGeometry(new THREE.ConeGeometry(4.45, 2.2, 4), [0, 4.25, -5.65], [0, Math.PI / 4, 0], [1.1, 1.0, 0.78]), color: '#C96B47' },
    // Whitewashed chimney with cozy terracotta pot
    { geometry: transformGeometry(new THREE.BoxGeometry(0.75, 1.7, 0.75), [-1.65, 4.5, -5.8]), color: '#EDE3D0' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.18, 0.22, 0.36, 12), [-1.65, 5.45, -5.8]), color: '#C96B47' },
    // Sage Dutch Cottage Door (return portal to Kitchen!)
    { geometry: transformGeometry(new THREE.BoxGeometry(1.18, 2.15, 0.14), [0, 1.25, -3.95]), color: '#7DA88B' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.84, 0.72, 0.16), [0, 1.78, -3.94]), color: '#FCEEC9' },
    { geometry: transformGeometry(new THREE.BoxGeometry(1.36, 0.14, 0.32), [0, 2.38, -3.92]), color: '#9C6B42' },
    // Cottage front windows with cream shutters
    { geometry: transformGeometry(new THREE.BoxGeometry(1.15, 0.95, 0.12), [-1.85, 1.85, -3.95]), color: '#FCEEC9' },
    { geometry: transformGeometry(new THREE.BoxGeometry(1.15, 0.95, 0.12), [1.85, 1.85, -3.95]), color: '#FCEEC9' },
    { geometry: transformGeometry(new THREE.BoxGeometry(1.26, 0.1, 0.22), [-1.85, 1.35, -3.9]), color: '#9C6B42' },
    { geometry: transformGeometry(new THREE.BoxGeometry(1.26, 0.1, 0.22), [1.85, 1.35, -3.9]), color: '#9C6B42' },
    // Porch roof overhang & chunky turned porch posts
    { geometry: transformGeometry(new THREE.BoxGeometry(3.2, 0.14, 1.65), [0, 2.68, -3.28], [0.16, 0, 0]), color: '#C96B47' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.09, 2.55, 10), [-1.42, 1.32, -2.62]), color: '#A77442' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.09, 2.55, 10), [1.42, 1.32, -2.62]), color: '#A77442' },
    // Cosy painted cottage Hen Coop tucked in the west meadow for rescued Dot!
    { geometry: transformGeometry(new THREE.BoxGeometry(1.15, 0.85, 0.92), [-5.95, 0.42, 3.85]), color: '#E8DFC8' },
    { geometry: transformGeometry(new THREE.ConeGeometry(0.92, 0.56, 4), [-5.95, 1.12, 3.85], [0, Math.PI / 4, 0]), color: '#C96B47' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.32, 0.42, 0.08), [-5.95, 0.24, 3.38]), color: '#7DA88B' },
    // Sunlit stone stepping-stone portal marker for Shrine of the Turning Wheel (South-East)!
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.52, 0.6, 0.14, 12), [4.55, 0.07, 4.35]), color: '#E7DCC6' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.3, 0.72, 0.3), [3.85, 0.36, 4.35]), color: '#E8DEC9' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.3, 0.72, 0.3), [5.25, 0.36, 4.35]), color: '#E8DEC9' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [3.85, 0.82, 4.35]), color: '#F5C954' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [5.25, 0.82, 4.35]), color: '#F5C954' },
  );

  // Rounded wooden perimeter farm fence & cheerful storybook apple trees framing the meadow!
  const addFenceSegment = (x1: number, z1: number, x2: number, z2: number, posts = 4): void => {
    for (let i = 0; i <= posts; i += 1) {
      const t = i / posts;
      const px = x1 + (x2 - x1) * t;
      const pz = z1 + (z2 - z1) * t;
      staticDecorParts.push({
        geometry: transformGeometry(new THREE.CylinderGeometry(0.075, 0.09, 0.88, 8), [px, 0.44, pz]),
        color: '#B68452',
      });
    }
    const len = Math.hypot(x2 - x1, z2 - z1);
    const angle = Math.atan2(x2 - x1, z2 - z1);
    const mx = (x1 + x2) * 0.5;
    const mz = (z1 + z2) * 0.5;
    for (const ry of [0.32, 0.64]) {
      staticDecorParts.push({
        geometry: transformGeometry(new THREE.BoxGeometry(0.08, 0.09, len), [mx, ry, mz], [0, angle, 0]),
        color: '#C7935D',
      });
    }
  };
  addFenceSegment(-7.4, -3.6, -7.4, 5.4, 5); // West meadow fence
  addFenceSegment(-7.4, 5.4, 7.2, 5.4, 8); // South meadow fence
  addFenceSegment(7.2, -3.6, 7.2, 0.3, 3); // North-East fence north of Orchard Gate
  addFenceSegment(7.2, 3.4, 7.2, 5.4, 2); // South-East fence south of Orchard Gate
  // Lamb meadow partial divider corner posts (open so Maren can stroll right in to pet Barnaby!)
  addFenceSegment(-7.2, 0.3, -4.4, 0.3, 2);

  // Chunky painted-clay apple trees set well outside the garden & south/east camera orbit ring (100% clear sightlines!)
  for (const [tx, tz, s] of [
    [-10.4, -4.8, 1.15],
    [-6.8, -8.2, 1.2],
    [5.8, -8.2, 1.15],
    [10.2, -5.2, 1.05],
    [-10.6, 2.2, 1.05],
  ]) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.22 * s, 0.3 * s, 1.6 * s, 10), [tx, 0.8 * s, tz]), color: '#8E5E3B' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(1.18 * s, 1), [tx, 2.2 * s, tz], [0, 0, 0], [1.1, 0.92, 1.1]), color: '#78AE5B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14 * s, 8, 8), [tx + 0.55 * s, 2.0 * s, tz + 0.55 * s]), color: '#DC5B48' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.13 * s, 8, 8), [tx - 0.5 * s, 2.35 * s, tz + 0.45 * s]), color: '#DC5B48' },
    );
  }

  // =========================================================================
  // THE 8 WASHABLE FARMSTEAD YARD SURFACES (100% REACHABLE, EXACT IDs!)
  // =========================================================================

  // 1. `yard:porch_steps` — Wide open cottage porch landing & front stone step!
  {
    const porchGroup = new THREE.Group();
    porchGroup.position.set(0, 0, -3.12);
    root.add(porchGroup);

    const parts: WashableSubPart[] = [
      ...buildVisibleBoxParts({
        width: 3.1,
        height: 0.22,
        depth: 1.45,
        offsetY: 0.11,
        faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 0.85,
      }),
      ...buildVisibleBoxParts({
        width: 2.2,
        height: 0.11,
        depth: 0.52,
        offsetY: 0.055,
        offsetZ: 0.96,
        faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
    ];
    staticDecorParts.push({
      geometry: transformGeometry(new THREE.BoxGeometry(3.06, 0.2, 1.42), [0, 0.1, -3.12]),
      color: '#D9C7A6',
    });

    registerWashable('yard:porch_steps', mergeWashableParts(parts), porchGroup, {
      color: '#F3E7D0',
      map: textures.cobbleStone,
      roughness: 0.82,
    }, 1.2);
  }

  // 2–5. `yard:bed_nw`, `yard:bed_ne`, `yard:bed_sw`, `yard:bed_se` — 4 Raised Garden Beds + 3D Crops (incl. Cloud-Mint!)
  const farmBeds = new Map<string, FarmBedVisual>();

  for (const bedDef of BED_LAYOUT) {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(bedDef.x, 0, bedDef.z);
    root.add(bedGroup);

    // Clean warm honey-oak raised bed timber walls (batched into staticDecorParts!)
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z - 0.58]), color: '#B87F46' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z + 0.58]), color: '#B87F46' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x - 0.82, 0.14, bedDef.z]), color: '#A8703B' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x + 0.82, 0.14, bedDef.z]), color: '#A8703B' },
    );

    // 100% open horizontal fertile soil surface inside timber rim -> effortlessly hits 100% clean!
    const soilGeo = new THREE.PlaneGeometry(1.56, 1.08, 1, 1);
    soilGeo.rotateX(-Math.PI / 2);
    soilGeo.translate(0, 0.24, 0);

    registerWashable(bedDef.surfaceId, soilGeo, bedGroup, {
      color: '#FFFFFF',
      map: textures.gardenSoil,
      roughness: 0.92,
    }, 0.9);

    // Sculpted 3D crop stages (Fizzberry, Honey-Turnip, Cloud-Mint) anchored cleanly on top of soil!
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

  // 6. `yard:outdoor_workbench` — Bram's Outdoor Tinkering Workbench (North-West garden terrace!)
  {
    const benchGroup = new THREE.Group();
    benchGroup.position.set(-4.05, 0, -1.95);
    root.add(benchGroup);

    const parts: WashableSubPart[] = [
      ...buildVisibleBoxParts({
        width: 1.85,
        height: 0.12,
        depth: 0.95,
        offsetY: 0.86,
        faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 1.72,
        height: 0.78,
        depth: 0.82,
        offsetY: 0.41,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.95,
      }),
    ];
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.82, 0.84, 0.88), [-4.05, 0.42, -1.98]), color: '#A77442' },
      // Brass gears, blueprint scroll & wooden mallet on Bram's outdoor bench!
      { geometry: transformGeometry(new THREE.TorusGeometry(0.11, 0.025, 8, 12), [-4.55, 0.96, -2.05], [Math.PI / 2, 0, 0]), color: '#E2B252' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.08, 0.02, 8, 12), [-4.32, 0.96, -1.85], [Math.PI / 2, 0, 0]), color: '#D47D4A' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.04, 0.04, 0.46, 10), [-3.55, 0.96, -1.95], [0, 0.25, Math.PI / 2]), color: '#4B7FA3' },
    );

    registerWashable('yard:outdoor_workbench', mergeWashableParts(parts), benchGroup, {
      color: '#E0B27A',
      map: textures.butcherBlock,
      roughness: 0.68,
      castShadow: true,
    }, 1.0);
  }

  // 7. `yard:duck_pond_rim` — Sparkling Duck Pond & Washable Cobble Rim (South-East garden!)
  let duckGroup: THREE.Group;
  {
    const pondGroup = new THREE.Group();
    pondGroup.position.set(4.55, 0, -1.25);
    root.add(pondGroup);

    // Sparkling turquoise pond water disc
    const waterDisc = new THREE.Mesh(
      trackGeo(ensureVertexColors(new THREE.CircleGeometry(1.22, 24))),
      waterMat,
    );
    waterDisc.rotation.x = -Math.PI / 2;
    waterDisc.position.y = 0.035;
    pondGroup.add(waterDisc);

    // Wide unobstructed flat stone coping ring with 100%-coverage polar uv1 -> ZERO dead center/corner pixels!
    const rawRimGeo = new THREE.RingGeometry(1.16, 1.78, 24);
    rawRimGeo.rotateX(-Math.PI / 2);
    const rimGeo = makePolarWashableDisc(rawRimGeo, 1.16, 1.78, 'xz');
    rimGeo.translate(0, 0.055, 0);
    registerWashable('yard:duck_pond_rim', rimGeo, pondGroup, {
      color: '#EFE5D2',
      map: textures.cobbleStone,
      roughness: 0.8,
    }, 1.35);

    // Adorable floating yellow wooden toy duckling bobbing happily on the pond!
    duckGroup = new THREE.Group();
    duckGroup.position.set(0.18, 0.08, -0.1);
    pondGroup.add(duckGroup);
    const duckMesh = new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 12, 10), [0, 0.04, 0], [0, 0, 0], [1.0, 0.82, 1.3]), color: '#F3C948' },
          { geometry: transformGeometry(new THREE.SphereGeometry(0.095, 10, 10), [0, 0.17, 0.13]), color: '#F3C948' },
          { geometry: transformGeometry(new THREE.ConeGeometry(0.038, 0.08, 8), [0, 0.16, 0.24], [Math.PI / 2, 0, 0]), color: '#E47D3E' },
        ]),
      ),
      decorMat,
    );
    duckGroup.add(duckMesh);
  }

  // 8. `yard:orchard_gate` — Sticky-Glaze-Sealed Orchard Gate (East Garden Path!)
  const orchardGateGroup = new THREE.Group();
  orchardGateGroup.position.set(6.75, 0, 1.85);
  root.add(orchardGateGroup);

  const gatePivot = new THREE.Group();
  gatePivot.position.set(0, 0, -1.25); // Hinges smoothly wide open once cleaned with Suds Cannon!
  orchardGateGroup.add(gatePivot);
  {
    // Tall timber & stone Orchard Archway flanking the gate
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(0.45, 2.55, 0.45), [6.75, 1.28, 0.42]), color: '#DDD1BD' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.45, 2.55, 0.45), [6.75, 1.28, 3.28]), color: '#DDD1BD' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.54, 0.34, 3.35), [6.75, 2.66, 1.85]), color: '#9C6B42' },
    );

    // 100% unobstructed West-facing (-X) gate door coated in glistening amber-violet Sticky Glaze!
    const gateParts = buildVisibleBoxParts({
      width: 0.14,
      height: 1.95,
      depth: 2.38,
      offsetY: 0.98,
      offsetZ: 1.25,
      faces: { nx: true, px: false, pz: false, nz: false, py: false, ny: false },
      uvScale: 0.9,
    });
    const gateBack = new THREE.Mesh(
      trackGeo(ensureVertexColors(new THREE.BoxGeometry(0.12, 1.92, 2.34), '#7DA88B')),
      decorMat,
    );
    gateBack.position.set(0.02, 0.98, 1.25);
    gatePivot.add(gateBack);

    registerWashable('yard:orchard_gate', mergeWashableParts(gateParts), gatePivot, {
      color: '#88B496',
      map: textures.sageWood,
      roughness: 0.65,
      castShadow: true,
    }, 1.3);
  }

  // Merge all static Yard architecture & decor into ONE draw call!
  const staticDecorMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticDecorParts)), decorMat);
  staticDecorMesh.castShadow = true;
  staticDecorMesh.receiveShadow = true;
  root.add(staticDecorMesh);

  // -------------------------------------------------------------------------
  // 3. Unlockable Cosy Farm Spruce-Ups (appear joyfully when bought with Dew!)
  // -------------------------------------------------------------------------
  const flowerboxesGroup = new THREE.Group();
  flowerboxesGroup.name = 'spruce:spruce_flowerboxes';
  flowerboxesGroup.visible = false;
  {
    const fbParts: ColoredGeoPart[] = [];
    for (const fx of [-1.85, 1.85]) {
      fbParts.push({ geometry: transformGeometry(new THREE.BoxGeometry(1.22, 0.22, 0.26), [fx, 1.28, -3.82]), color: '#C96B47' });
      const bloomColors = ['#F28B82', '#F7D060', '#B39DDB', '#FFF8E7', '#F28B82'];
      for (let i = 0; i < bloomColors.length; i += 1) {
        fbParts.push({
          geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 8), [fx - 0.44 + i * 0.22, 1.46, -3.8]),
          color: bloomColors[i],
        });
      }
    }
    // Sunny flower planters flanking porch steps too!
    for (const px of [-1.68, 1.68]) {
      fbParts.push(
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.22, 0.17, 0.28, 12), [px, 0.14, -2.28]), color: '#C96B47' },
        { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.24, 1), [px, 0.36, -2.28]), color: '#78B659' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.09, 8, 8), [px + 0.1, 0.5, -2.24]), color: '#F7D060' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.08, 8, 8), [px - 0.09, 0.48, -2.22]), color: '#F28B82' },
      );
    }
    flowerboxesGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(fbParts)), decorMat));
  }
  root.add(flowerboxesGroup);

  const fairyLightsGroup = new THREE.Group();
  fairyLightsGroup.name = 'spruce:spruce_fairy_lights';
  fairyLightsGroup.visible = false;
  {
    const poleParts: ColoredGeoPart[] = [];
    const bulbParts: ColoredGeoPart[] = [];
    const anchors: Array<[number, number]> = [[-2.6, -0.4], [2.6, -0.4], [2.6, 4.1], [-2.6, 4.1]];
    for (const [ax, az] of anchors) {
      poleParts.push({
        geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.065, 2.35, 8), [ax, 1.18, az]),
        color: '#9C6B42',
      });
    }
    for (let i = 0; i < anchors.length; i += 1) {
      const [x1, z1] = anchors[i];
      const [x2, z2] = anchors[(i + 1) % anchors.length];
      for (let b = 1; b <= 6; b += 1) {
        const t = b / 7;
        const sag = Math.sin(t * Math.PI) * 0.28;
        bulbParts.push({
          geometry: transformGeometry(new THREE.SphereGeometry(0.065, 8, 8), [
            x1 + (x2 - x1) * t,
            2.26 - sag,
            z1 + (z2 - z1) * t,
          ]),
          color: b % 2 === 0 ? '#FFE27A' : '#FFF7D0',
        });
      }
    }
    fairyLightsGroup.add(
      new THREE.Mesh(trackGeo(mergeColoredGeometries(poleParts)), decorMat),
      new THREE.Mesh(trackGeo(mergeColoredGeometries(bulbParts)), fairyGlowMat),
    );
  }
  root.add(fairyLightsGroup);

  // Stage 3B Cosy Farm Spruce-Ups (#3 & #4): Stepping Stones & Pond Lanterns + Sea-Glass Wind-Chime Arch!
  const pondStonesGroup = new THREE.Group();
  pondStonesGroup.name = 'spruce:spruce_pond_stones';
  {
    const stoneParts: ColoredGeoPart[] = [];
    for (const [sx, sz, r] of [
      [2.65, -0.35, 0.28],
      [3.15, -0.75, 0.26],
      [2.85, -1.65, 0.27],
      [3.55, -2.55, 0.26],
      [4.55, -3.15, 0.29],
    ]) {
      stoneParts.push({
        geometry: transformGeometry(new THREE.CylinderGeometry(r, r * 1.08, 0.08, 10), [sx, 0.04, sz]),
        color: '#E7DCC8',
      });
    }
    // Twin coastal brass pond lantern posts!
    for (const [lx, lz] of [[3.05, -2.1], [5.85, -2.35]]) {
      stoneParts.push(
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.05, 0.065, 1.05, 8), [lx, 0.52, lz]), color: '#8E623D' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 8, 8), [lx, 1.12, lz]), color: '#FFE588' },
      );
    }
    pondStonesGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(stoneParts)), decorMat));
  }

  const seaGlassChimesGroup = new THREE.Group();
  seaGlassChimesGroup.name = 'spruce:spruce_sea_glass_chimes';
  {
    const chimeParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.065, 0.075, 2.35, 8), [-1.42, 1.18, -0.45]), color: '#B58454' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.065, 0.075, 2.35, 8), [1.42, 1.18, -0.45]), color: '#B58454' },
      { geometry: transformGeometry(new THREE.BoxGeometry(3.15, 0.14, 0.22), [0, 2.35, -0.45]), color: '#C79662' },
    ];
    const seaGlassCols = ['#7AE3D8', '#F4998A', '#A8E8F5', '#FFE27A', '#88D8B8'];
    for (let i = 0; i < 5; i += 1) {
      const gx = -1.0 + i * 0.5;
      chimeParts.push(
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.032, 0.032, 0.34 + (i % 2) * 0.12, 8), [gx, 2.04, -0.45]), color: seaGlassCols[i] },
      );
    }
    seaGlassChimesGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(chimeParts)), decorMat));
  }

  // Stage 3C Cosy Farm Spruce-Ups (#5 & #6): Sunlit Greenhouse Awning + Plush Knitted Animal Beds!
  const greenhouseAwningGroup = new THREE.Group();
  greenhouseAwningGroup.name = 'spruce:spruce_greenhouse_awning';
  {
    const awParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 8), [-5.0, 1.1, -1.35]), color: '#8A9E84' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.06, 0.07, 2.2, 8), [-3.1, 1.1, -1.35]), color: '#8A9E84' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.35, 0.12, 1.35), [-4.05, 2.26, -1.9], [0.22, 0, 0]), color: '#86C9A6' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.38, 0.08, 0.25), [-4.05, 2.1, -1.24]), color: '#FFF6E4' },
    ];
    greenhouseAwningGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(awParts)), decorMat));
  }

  const plushBedsGroup = new THREE.Group();
  plushBedsGroup.name = 'spruce:spruce_plush_animal_beds';
  {
    const cushionParts: ColoredGeoPart[] = [];
    for (const [bx, bz, col] of [
      [-4.2, 2.4, '#E89B96'],
      [2.25, -2.55, '#96C9A8'],
      [3.35, 3.6, '#F4CE7C'],
      [-2.55, 4.35, '#A6C8E8'],
    ] as const) {
      cushionParts.push(
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.44, 0.48, 0.12, 12), [bx, 0.06, bz]), color: col },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.38, 0.08, 8, 14), [bx, 0.12, bz], [Math.PI / 2, 0, 0]), color: '#FFF6E6' },
      );
    }
    plushBedsGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(cushionParts)), decorMat));
  }

  // Stage 3D Cosy Farm Spruce-Ups (#7 & #8): Highland Heather Arch + Sunlit Garden Tea Pavilion!
  const heatherArchGroup = new THREE.Group();
  heatherArchGroup.name = 'spruce:spruce_heather_arch';
  {
    const hParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.1, 2.35, 8), [-1.55, 1.18, 4.75]), color: '#9E6E42' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.1, 2.35, 8), [1.55, 1.18, 4.75]), color: '#9E6E42' },
      { geometry: transformGeometry(new THREE.TorusGeometry(1.55, 0.12, 8, 18, Math.PI), [0, 2.35, 4.75]), color: '#B488C8' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.28, 0), [-1.1, 3.35, 4.75]), color: '#C699DB' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.3, 0), [0.0, 3.9, 4.75]), color: '#D8B2EB' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.28, 0), [1.1, 3.35, 4.75]), color: '#C699DB' },
    ];
    heatherArchGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(hParts)), decorMat));
  }

  const teaPavilionGroup = new THREE.Group();
  teaPavilionGroup.name = 'spruce:spruce_tea_pavilion';
  {
    const pParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.CylinderGeometry(1.15, 1.25, 0.16, 8), [-5.65, 0.08, 1.35]), color: '#E8DCC6' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.45, 0.35, 0.65, 10), [-5.65, 0.45, 1.35]), color: '#B58250' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.52, 0.52, 0.08, 12), [-5.65, 0.8, 1.35]), color: '#F5EAD6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 10, 8), [-5.65, 0.96, 1.35]), color: '#E8C252' },
    ];
    teaPavilionGroup.add(new THREE.Mesh(trackGeo(mergeColoredGeometries(pParts)), decorMat));
  }

  // -------------------------------------------------------------------------
  // 4. Characters Outdoors: Barnaby (wool_lamb), ALL 15 Rescued Animals (#2–16) & Bram!
  // -------------------------------------------------------------------------
  const barnaby = createBarnabyCharacter(textures);
  root.add(barnaby.root);

  // Rescued animals move into dedicated cosy Farmstead nooks once befriended!
  // castShadow: false on small rescued critters + detached grimeCoat = ONLY 1 draw call per living Farmstead animal!
  interface FarmAnimalSlot {
    readonly id: CreatureId;
    readonly name: string;
    readonly anchor: THREE.Vector3;
    readonly rig: WashableCreatureRig;
    rescued: boolean;
  }
  const rescuedAnimalSpecs: ReadonlyArray<{ readonly id: CreatureId; readonly name: string; readonly anchor: THREE.Vector3 }> = [
    { id: 'speckled_hen', name: 'Dot the Speckled Hen', anchor: new THREE.Vector3(-4.85, 0, 3.35) },
    { id: 'hedge_piglet', name: 'Bramble the Hedgehog', anchor: new THREE.Vector3(2.35, 0, -2.55) },
    { id: 'orchard_bunny', name: 'Clover the Lop-Eared Bunny', anchor: new THREE.Vector3(3.45, 0, 3.55) },
    { id: 'harbour_seal', name: 'Mackerel the Harbour Seal Pup', anchor: new THREE.Vector3(3.65, 0, 0.45) },
    { id: 'puffin_chick', name: 'Pebble the Puffin Chick', anchor: new THREE.Vector3(-2.65, 0, 4.45) },
    { id: 'teacup_crab', name: 'Crumpet the Teacup Hermit Crab', anchor: new THREE.Vector3(5.45, 0, 0.15) },
    { id: 'coastal_otter', name: 'Salty the Coastal Otter', anchor: new THREE.Vector3(5.65, 0, -2.15) },
    { id: 'barn_owlet', name: 'Biscuit the Barn Owlet', anchor: new THREE.Vector3(-2.25, 0, -2.45) },
    { id: 'red_squirrel', name: 'Russet the Red Squirrel', anchor: new THREE.Vector3(-6.15, 0, -0.35) },
    { id: 'moss_tortoise', name: 'Teacosy the Moss-Tortoise', anchor: new THREE.Vector3(0.0, 0, 4.35) },
    { id: 'woodland_fox', name: 'Marmalade the Fox Kit', anchor: new THREE.Vector3(-3.35, 0, -0.55) },
    { id: 'highland_calf', name: 'Hamish the Highland Calf', anchor: new THREE.Vector3(-4.2, 0, 1.55) },
    { id: 'mountain_goat', name: 'Thistle the Mountain Goat Kid', anchor: new THREE.Vector3(2.75, 0, 4.55) },
    { id: 'pine_marten', name: 'Heather the Pine Marten', anchor: new THREE.Vector3(-5.85, 0, -2.45) },
    { id: 'meadow_skylark', name: 'Larkin the Meadow Skylark', anchor: new THREE.Vector3(1.55, 0, -1.65) },
  ];
  const rescuedAnimals = new Map<CreatureId, FarmAnimalSlot>();
  for (const spec of rescuedAnimalSpecs) {
    const rig = createWashableCreature(spec.id, textures, { castShadow: false });
    rig.root.position.copy(spec.anchor);
    rig.setState(true, 1);
    // Attach into scene graph ONLY when rescued -> zero draw-call cost until befriended!
    rescuedAnimals.set(spec.id, {
      id: spec.id,
      name: spec.name,
      anchor: spec.anchor,
      rig,
      rescued: false,
    });
  }

  const outdoorBram = createBramCharacter(textures);
  outdoorBram.root.position.set(-4.05, 0, -2.85);
  outdoorBram.root.rotation.y = 0.2;
  root.add(outdoorBram.root);

  // -------------------------------------------------------------------------
  // 5. Collision Bounds, Obstacles & Interactive POIs
  // -------------------------------------------------------------------------
  const roomBounds = { minX: -6.9, maxX: 6.3, minZ: -3.55, maxZ: 4.95 };
  const baseObstacles: KitchenObstacleBox[] = [
    { id: 'cottage_north', minX: -3.0, maxX: 3.0, minZ: -7.5, maxZ: -3.85 },
    { id: 'outdoor_workbench', minX: -5.05, maxX: -3.05, minZ: -2.95, maxZ: -1.42 },
    { id: 'duck_pond_center', minX: 3.55, maxX: 5.55, minZ: -2.25, maxZ: -0.25 },
  ];

  const pois: KitchenPoi[] = [
    {
      kind: 'yard_to_kitchen',
      label: 'Enter Cottage Kitchen',
      position: new THREE.Vector3(0, 0.8, -3.55),
      radius: 1.7,
    },
    {
      kind: 'yard_workbench',
      label: "Bram's Workbench (Tinker & Spruce-Ups)",
      position: new THREE.Vector3(-4.05, 0.9, -1.7),
      radius: 1.9,
    },
    ...BED_LAYOUT.map((b) => ({
      kind: 'yard_bed' as const,
      label: 'Raised Garden Bed',
      position: new THREE.Vector3(b.x, 0.3, b.z),
      radius: 1.55,
      targetId: b.bedId,
    })),
    {
      kind: 'yard_orchard_gate',
      label: 'Enter Sunmallow Orchard',
      position: new THREE.Vector3(6.25, 1.0, 1.85),
      radius: 1.95,
      targetId: 'sunmallow_orchard',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Turning Wheel',
      position: new THREE.Vector3(4.55, 0.7, 4.35),
      radius: 1.7,
      targetId: 'shrine_turning_wheel',
    },
  ];

  const spawnFromKitchen = new THREE.Vector3(0, 0, -1.8);
  const spawnFromKitchenYaw = 0; // Faces South (+Z) straight out over the sunny raised garden beds!
  const spawnFromShrine = new THREE.Vector3(5.35, 0, 1.85);
  const spawnFromShrineYaw = -Math.PI / 2;

  let gateOpen = false;
  let gateAngle = 0;
  let elapsed = 0;
  const _animalPos = new THREE.Vector3();

  return {
    root,
    surfaces,
    washableMeshes,
    obstacles: baseObstacles,
    roomBounds,
    pois,
    barnaby,
    outdoorBram,
    spawnFromKitchen,
    spawnFromKitchenYaw,
    spawnFromShrine,
    spawnFromShrineYaw,
    farmBeds,
    getActivePois(): readonly KitchenPoi[] {
      const list: KitchenPoi[] = [...pois];
      for (const slot of rescuedAnimals.values()) {
        if (!slot.rescued) continue;
        slot.rig.getWorldPosition(_animalPos);
        list.push({
          kind: 'creature_pet',
          label: `Pet ${slot.name}`,
          position: _animalPos.clone().setY(0.55),
          radius: 1.85,
          targetId: slot.id,
        });
      }
      return list;
    },
    syncFarmBeds(beds: readonly FarmBedState[]): void {
      syncFarmBedVisuals(farmBeds, beds);
    },
    syncFarmSpruceUps(unlockedIds: readonly string[]): void {
      const set = new Set(unlockedIds);
      flowerboxesGroup.visible = set.has('spruce_flowerboxes');
      fairyLightsGroup.visible = set.has('spruce_fairy_lights');
      if (set.has('spruce_pond_stones')) {
        if (!pondStonesGroup.parent) root.add(pondStonesGroup);
      } else if (pondStonesGroup.parent) {
        root.remove(pondStonesGroup);
      }
      if (set.has('spruce_sea_glass_chimes')) {
        if (!seaGlassChimesGroup.parent) root.add(seaGlassChimesGroup);
      } else if (seaGlassChimesGroup.parent) {
        root.remove(seaGlassChimesGroup);
      }
      if (set.has('spruce_greenhouse_awning')) {
        if (!greenhouseAwningGroup.parent) root.add(greenhouseAwningGroup);
      } else if (greenhouseAwningGroup.parent) {
        root.remove(greenhouseAwningGroup);
      }
      if (set.has('spruce_plush_animal_beds')) {
        if (!plushBedsGroup.parent) root.add(plushBedsGroup);
      } else if (plushBedsGroup.parent) {
        root.remove(plushBedsGroup);
      }
      if (set.has('spruce_heather_arch')) {
        if (!heatherArchGroup.parent) root.add(heatherArchGroup);
      } else if (heatherArchGroup.parent) {
        root.remove(heatherArchGroup);
      }
      if (set.has('spruce_tea_pavilion')) {
        if (!teaPavilionGroup.parent) root.add(teaPavilionGroup);
      } else if (teaPavilionGroup.parent) {
        root.remove(teaPavilionGroup);
      }
    },
    syncRescuedCreature(creatureId: CreatureId, state: CreatureState): void {
      const slot = rescuedAnimals.get(creatureId);
      if (!slot) return;
      slot.rescued = state.rescued;
      if (state.rescued) {
        if (!slot.rig.root.parent) root.add(slot.rig.root);
      } else if (slot.rig.root.parent) {
        root.remove(slot.rig.root);
      }
      slot.rig.setState(state.rescued, state.washProgress);
    },
    triggerCreaturePet(creatureId: CreatureId): boolean {
      const slot = rescuedAnimals.get(creatureId);
      if (!slot || !slot.rescued) return false;
      slot.rig.triggerPet();
      return true;
    },
    getCreatureWorldPosition(creatureId: CreatureId, out: THREE.Vector3): THREE.Vector3 | null {
      const slot = rescuedAnimals.get(creatureId);
      if (!slot || !slot.rescued) return null;
      return slot.rig.getWorldPosition(out);
    },
    setOrchardGateOpen(open: boolean): void {
      gateOpen = open;
    },
    isOrchardGateOpen(): boolean {
      return gateOpen;
    },
    triggerSurfaceBounce(surfaceId: string): void {
      const entry = surfaces.get(surfaceId);
      if (entry && !surfaceId.startsWith('yard:bed_') && surfaceId !== 'yard:porch_steps' && surfaceId !== 'yard:duck_pond_rim') {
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
    update(dtSec, marenPos, reducedMotion, onBarnabyBurst): void {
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

      // Smoothly swing Orchard Gate wide open when Sticky Glaze is washed clean!
      const targetAngle = gateOpen ? -Math.PI * 0.62 : 0;
      gateAngle += (targetAngle - gateAngle) * Math.min(1, dt * 4.5);
      gatePivot.rotation.y = gateAngle;

      // Gentle cheerful crop breathing / ripe sparkle wiggle (Fizzberry, Honey-Turnip, Cloud-Mint!)
      animateFarmBedVisuals(farmBeds, elapsed, m);

      // Bobbing wooden duckling on the duck pond
      duckGroup.position.y = 0.075 + Math.sin(elapsed * 2.6) * 0.018 * m;
      duckGroup.rotation.y = elapsed * 0.35 * m;

      // Gentle twinkle on fairy lights once unlocked
      if (fairyLightsGroup.visible) {
        fairyGlowMat.emissiveIntensity = 1.05 + Math.sin(elapsed * 3.8) * 0.25 * m;
      }

      barnaby.update(dt, marenPos, reducedMotion, onBarnabyBurst);
      for (const slot of rescuedAnimals.values()) {
        if (slot.rescued) {
          slot.rig.update(dt, slot.anchor, marenPos, reducedMotion, onBarnabyBurst);
        }
      }
      outdoorBram.update(dt, marenPos, reducedMotion);
    },
    dispose(): void {
      for (const entry of surfaces.values()) entry.handle.dispose();
      surfaces.clear();
      barnaby.dispose();
      for (const slot of rescuedAnimals.values()) slot.rig.dispose();
      rescuedAnimals.clear();
      outdoorBram.dispose();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
