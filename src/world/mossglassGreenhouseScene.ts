import * as THREE from 'three';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  GrimeType,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { MOSSGLASS_GREENHOUSE_SURFACES } from '../data/greenhouse';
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

export const GREENHOUSE_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#DCEFE0',
  fogHex: '#E8F4E6',
  fogDensity: 0.006,
  baseDist: 5.8,
  defaultPitch: 0.44,
  defaultYaw: 0.16,
  clampMinX: -10.5,
  clampMaxX: 10.5,
  clampMinZ: -3.0, // Strictly south of Grand Glasshouse Dome & north birch ridge
  clampMaxZ: 11.5,
  clampMaxY: 6.6,
  noGoBoxes: [
    // Never allow orbiting inside Grand Glasshouse Dome or Fern Tea Pavilion!
    { minX: -2.8, maxX: 2.8, minZ: -8.0, maxZ: -2.1, pushOutZ: -2.1 },
    { minX: -7.8, maxX: -3.2, minZ: -7.5, maxZ: -2.1, pushOutZ: -2.1 },
  ],
};

export const DEFAULT_GREENHOUSE_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'greenhouse:fern_pavilion': { displayName: 'Fern Tea Pavilion', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'greenhouse:grand_dome': { displayName: 'Grand Glasshouse Dome', maskTier: 'hero', grimeType: 'taffy_vine', material: 'ceramic' },
  'greenhouse:clockwork_apiary': { displayName: 'Clockwork Apiary', maskTier: 'medium', grimeType: 'taffy_vine', material: 'copper' },
  'greenhouse:canopy_ropeway': { displayName: 'Canopy Rope-Way Tower', maskTier: 'medium', grimeType: 'taffy_vine', material: 'wood' },
  'greenhouse:gravy_geyser': { displayName: 'Gravy-Geyser Clearing', maskTier: 'medium', grimeType: 'taffy_vine', material: 'stone' },
  'greenhouse:bed_east': { displayName: 'East Exotic Glasshouse Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'greenhouse:bed_west': { displayName: 'West Exotic Glasshouse Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'greenhouse:curio_skylight': { displayName: 'Fern-Pressed Curio Cup', maskTier: 'small', grimeType: 'taffy_vine', material: 'ceramic' },
  'greenhouse:curio_lantern': { displayName: 'Lantern-Gold Curio Cup', maskTier: 'small', grimeType: 'sticky_glaze', material: 'ceramic' },
  'greenhouse:curio_birch': { displayName: 'Birch-Leaf Curio Cup', maskTier: 'small', grimeType: 'roast_grime', material: 'ceramic' },
  'greenhouse:briar_bench': { displayName: 'Briar Woods Garden Bench', maskTier: 'small', grimeType: 'roast_grime', material: 'wood' },
};

const GREENHOUSE_BED_LAYOUT: ReadonlyArray<{
  readonly bedId: string;
  readonly surfaceId: string;
  readonly x: number;
  readonly z: number;
}> = [
  { bedId: 'bed:greenhouse_west', surfaceId: 'greenhouse:bed_west', x: -2.65, z: 2.35 },
  { bedId: 'bed:greenhouse_east', surfaceId: 'greenhouse:bed_east', x: 2.65, z: 2.35 },
];

export interface MossglassGreenhouseBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly farmBeds: ReadonlyMap<string, SharedFarmBedVisual>;
  readonly spawnDefault: THREE.Vector3;
  readonly spawnDefaultYaw: number;
  readonly spawnFromShrine7: THREE.Vector3;
  readonly spawnFromShrine8: THREE.Vector3;
  readonly spawnFromShrine9: THREE.Vector3;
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
 * Builds Stage 3C Region 3: Mossglass Greenhouse & Briar Woods!
 * - Dappled sunlit Victorian botanical glade with whitewashed birch groves strictly outside orbit ring
 * - All 11 exact washable Stage 3C greenhouse surfaces (100% reachable, zero occlusion!)
 * - Grand Glasshouse Dome (6 animated pastel butterflies once clean!), Fern Tea Pavilion,
 *   Clockwork Apiary (turning brass gears!), Canopy Rope-Way shortcut tower, Gravy-Geyser clearing
 *   (calms into warm turquoise mineral spring!), 2 exotic raised beds, Briar Bench,
 *   3 sculpted Curio Teacups, 3 Bram Sticky Note relays, Shrines 7–9 portals, and Creatures #9–12!
 */
export function buildMossglassGreenhouseScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): MossglassGreenhouseBuild {
  const root = new THREE.Group();
  root.name = 'MossglassGreenhouse';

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

  const canonicalMap = new Map(MOSSGLASS_GREENHOUSE_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_GREENHOUSE_SURFACE_SPECS[surfaceId];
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
  const mossFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#CCE6BE',
      map: textures.meadowGrass,
      vertexColors: true,
      roughness: 0.9,
    }),
  );
  const cobbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#EFE5D2',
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
  const springWaterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5CE0D2',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#38B8AE',
      emissiveIntensity: 0.35,
      roughness: 0.14,
      metalness: 0.08,
    }),
  );

  const staticDecorParts: ColoredGeoPart[] = [];
  const pathGeos: THREE.BufferGeometry[] = [];

  // -------------------------------------------------------------------------
  // 1. Lush Mossy Botanical Glade, Cobble Garden Paths & Outer Birch Trees
  // -------------------------------------------------------------------------
  const gladeGeo = ensureVertexColors(new THREE.CircleGeometry(19.5, 44));
  gladeGeo.rotateX(-Math.PI / 2);
  const gladeMesh = new THREE.Mesh(trackGeo(gladeGeo), mossFloorMat);
  gladeMesh.receiveShadow = true;
  root.add(gladeMesh);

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
  pushPath(14.5, 1.9, 0, 0.8);
  pushPath(2.2, 8.6, 0, 0.2);
  const pathsMesh = new THREE.Mesh(trackGeo(mergeStaticGeometries(pathGeos)), cobbleMat);
  pathsMesh.receiveShadow = true;
  root.add(pathsMesh);

  // Silver-white painted Birch trees & fern clusters strictly OUTSIDE camera orbit ring (x < -11 / x > 11 / z < -8.2)!
  for (const [tx, tz, s] of [
    [-11.8, -4.5, 1.25],
    [-11.5, 1.5, 1.15],
    [-11.2, 6.2, 1.1],
    [-7.5, -9.2, 1.3],
    [0.0, -9.8, 1.25],
    [7.5, -9.2, 1.3],
    [11.8, -4.2, 1.2],
    [11.4, 1.8, 1.15],
    [11.2, 6.4, 1.1],
  ]) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.2 * s, 0.26 * s, 2.5 * s, 10), [tx, 1.25 * s, tz]), color: '#F0ECE0' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(1.32 * s, 1), [tx, 2.9 * s, tz], [0, 0, 0], [1.15, 0.92, 1.15]), color: '#5DA668' },
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.55 * s, 0), [tx + 0.5 * s, 0.35 * s, tz + 0.5 * s]), color: '#78BF6A' },
    );
  }

  // Shrine 7, 8, 9 sunlit botanical threshold portals!
  // Shrine 7 (Steamed Glass) - West Fern Arch
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.34, 1.0, 0.34), [-7.55, 0.5, 2.95]), color: '#DCE8D8' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.34, 1.0, 0.34), [-7.55, 0.5, 4.55]), color: '#DCE8D8' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-7.55, 1.12, 2.95]), color: '#8AE6D0' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-7.55, 1.12, 4.55]), color: '#8AE6D0' },
  );
  // Shrine 8 (Whirling Brush) - South-East Mosaic Stepping Portal
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.58, 0.65, 0.14, 12), [6.4, 0.07, 3.95]), color: '#E8DFC8' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.32, 0.85, 0.32), [5.65, 0.42, 3.95]), color: '#B58250' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.32, 0.85, 0.32), [7.15, 0.42, 3.95]), color: '#B58250' },
  );
  // Shrine 9 (Lantern Grove) - North-East Glowing Lantern Arch
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 1.15, 0.36), [6.85, 0.58, -3.55]), color: '#8E623D' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 1.15, 0.36), [8.15, 0.58, -3.55]), color: '#8E623D' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.16, 8, 8), [6.85, 1.28, -3.55]), color: '#FFE066' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.16, 8, 8), [8.15, 1.28, -3.55]), color: '#FFE066' },
  );

  // -------------------------------------------------------------------------
  // 2. ALL 11 EXACT STAGE 3C WASHABLE SURFACES (100% REACHABLE!)
  // -------------------------------------------------------------------------

  // 1. `greenhouse:fern_pavilion` (medium 64×64, wood, roast_grime) — North-West Cedar Tea Pavilion!
  {
    const pavGroup = new THREE.Group();
    pavGroup.position.set(-5.35, 0, -3.85);
    root.add(pavGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(3.1, 0.24, 2.3), [-5.35, 0.12, -3.85]), color: '#A77442' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.1, 0.12, 2.35, 8), [-6.7, 1.25, -4.8]), color: '#8C5E3A' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.1, 0.12, 2.35, 8), [-4.0, 1.25, -4.8]), color: '#8C5E3A' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.1, 0.12, 2.35, 8), [-6.7, 1.25, -2.9]), color: '#8C5E3A' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.1, 0.12, 2.35, 8), [-4.0, 1.25, -2.9]), color: '#8C5E3A' },
      { geometry: transformGeometry(new THREE.ConeGeometry(2.65, 1.15, 4), [-5.35, 2.95, -3.85], [0, Math.PI / 4, 0], [1.1, 1.0, 0.85]), color: '#589C6A' },
    );

    const pavFace = new THREE.PlaneGeometry(2.75, 1.75, 1, 1);
    pavFace.translate(0, 1.12, 1.02);
    registerWashable('greenhouse:fern_pavilion', pavFace, pavGroup, {
      color: '#DFB682',
      map: textures.butcherBlock,
      roughness: 0.7,
      castShadow: true,
    }, 1.45);
  }

  // 2. `greenhouse:grand_dome` (hero 128×128, ceramic, taffy_vine) — Victorian Grand Glasshouse Dome + Butterflies!
  const butterflyGroup = new THREE.Group();
  butterflyGroup.position.set(0, 2.15, -2.95);
  butterflyGroup.visible = false;
  root.add(butterflyGroup);
  const butterflies: THREE.Mesh[] = [];
  const bfColors = ['#8EE3F5', '#F9A8C4', '#FFE27A', '#C8B4F8', '#9CE8C4', '#F8B888'];
  for (let i = 0; i < 6; i += 1) {
    const bf = new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.09, 8, 6), [-0.075, 0, 0], [0, 0, 0.35], [1.2, 0.25, 0.9]), color: bfColors[i] },
          { geometry: transformGeometry(new THREE.SphereGeometry(0.09, 8, 6), [0.075, 0, 0], [0, 0, -0.35], [1.2, 0.25, 0.9]), color: bfColors[i] },
          { geometry: transformGeometry(new THREE.CapsuleGeometry(0.018, 0.08, 4, 6), [0, 0, 0], [Math.PI / 2, 0, 0]), color: '#3D3129' },
        ]),
      ),
      decorMat,
    );
    butterflyGroup.add(bf);
    butterflies.push(bf);
  }

  {
    const domeGroup = new THREE.Group();
    domeGroup.position.set(0, 0, -4.45);
    root.add(domeGroup);

    // Victorian wrought-iron ribs, back shell, gleaming finial cupola & potted indoor ferns!
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(2.15, 2.25, 2.4, 18, 1, false, Math.PI * 0.5, Math.PI), [0, 1.2, -4.45]), color: '#B4E6D6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(2.18, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), [0, 2.4, -4.45]), color: '#C6EFE2' },
      { geometry: transformGeometry(new THREE.TorusGeometry(2.22, 0.09, 8, 24), [0, 2.4, -4.45], [Math.PI / 2, 0, 0]), color: '#F6F1E4' },
      { geometry: transformGeometry(new THREE.TorusGeometry(2.28, 0.1, 8, 24), [0, 0.14, -4.45], [Math.PI / 2, 0, 0]), color: '#E8DFCE' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.24, 10, 8), [0, 4.72, -4.45]), color: '#F4C954' },
    );

    // 180-deg room-facing (+Z) curved Victorian conservatory glass wall -> 100% single-sheet UV coverage!
    const domeFront = new THREE.CylinderGeometry(2.18, 2.28, 2.35, 20, 1, true, -Math.PI * 0.5, Math.PI);
    domeFront.translate(0, 1.22, 0);
    registerWashable('greenhouse:grand_dome', domeFront, domeGroup, {
      color: '#CCF2E4',
      map: textures.ceramicGlaze,
      roughness: 0.3,
      castShadow: true,
    }, 2.2);
  }

  // 3. `greenhouse:clockwork_apiary` (medium 64×64, copper, taffy_vine) — North-East Copper Apiary + Turning Gear!
  const apiaryGear = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.TorusGeometry(0.36, 0.075, 8, 12), [0, 0, 0]), color: '#F4C64E' },
        { geometry: transformGeometry(new THREE.BoxGeometry(0.88, 0.12, 0.08), [0, 0, 0]), color: '#E0AF4E' },
        { geometry: transformGeometry(new THREE.BoxGeometry(0.12, 0.88, 0.08), [0, 0, 0]), color: '#E0AF4E' },
      ]),
    ),
    decorMat,
  );
  apiaryGear.position.set(4.55, 1.75, -2.92);
  root.add(apiaryGear);

  {
    const apiaryGroup = new THREE.Group();
    apiaryGroup.position.set(4.55, 0, -3.55);
    root.add(apiaryGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.88, 0.96, 1.85, 6), [4.55, 0.92, -3.55]), color: '#D4824E' },
      { geometry: transformGeometry(new THREE.ConeGeometry(1.12, 0.82, 6), [4.55, 2.26, -3.55]), color: '#E6A84C' },
    );

    const apiaryFace = new THREE.PlaneGeometry(1.55, 1.55, 1, 1);
    apiaryFace.translate(0, 0.92, 0.84);
    registerWashable('greenhouse:clockwork_apiary', apiaryFace, apiaryGroup, {
      color: '#E69B5A',
      map: textures.hammeredCopper,
      metalness: 0.7,
      roughness: 0.28,
      castShadow: true,
    }, 1.3);
  }

  // 4. `greenhouse:canopy_ropeway` (medium 64×64, wood, taffy_vine) — West Timber Gondola Shortcut Tower!
  {
    const ropeGroup = new THREE.Group();
    ropeGroup.position.set(-6.45, 0, 0.45);
    root.add(ropeGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.65, 2.55, 1.85), [-6.6, 1.28, 0.45]), color: '#9E6E42' },
      { geometry: transformGeometry(new THREE.ConeGeometry(1.55, 0.95, 4), [-6.6, 3.02, 0.45], [0, Math.PI / 4, 0]), color: '#589668' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.38, 0.06, 8, 14), [-6.6, 2.75, 1.4]), color: '#E0AF4E' },
    );

    const ropeFace = new THREE.PlaneGeometry(1.75, 2.1, 1, 1);
    ropeFace.rotateY(Math.PI / 2);
    ropeFace.translate(0.74, 1.12, 0);
    registerWashable('greenhouse:canopy_ropeway', ropeFace, ropeGroup, {
      color: '#DFB27A',
      map: textures.butcherBlock,
      roughness: 0.7,
    }, 1.4);
  }

  // 5. `greenhouse:gravy_geyser` (medium 64×64, stone, taffy_vine) — South-East Mineral Spring Clearing!
  const geyserWaterDisc = new THREE.Mesh(
    trackGeo(ensureVertexColors(new THREE.CircleGeometry(1.12, 22))),
    springWaterMat,
  );
  geyserWaterDisc.rotation.x = -Math.PI / 2;
  geyserWaterDisc.position.set(4.85, 0.055, 0.95);
  geyserWaterDisc.visible = false;
  root.add(geyserWaterDisc);

  {
    const geyserGroup = new THREE.Group();
    geyserGroup.position.set(4.85, 0, 0.95);
    root.add(geyserGroup);

    const rimGeo = makePolarWashableDisc(
      new THREE.RingGeometry(1.08, 1.75, 22).rotateX(-Math.PI / 2),
      1.08,
      1.75,
      'xz',
    );
    rimGeo.translate(0, 0.075, 0);
    registerWashable('greenhouse:gravy_geyser', rimGeo, geyserGroup, {
      color: '#EFE5D2',
      map: textures.cobbleStone,
      roughness: 0.8,
    }, 1.45);
  }

  // 6–7. `greenhouse:bed_east` & `greenhouse:bed_west` — 2 Exotic Raised Farm Beds + 3D Crops!
  const farmBeds = new Map<string, SharedFarmBedVisual>();
  for (const bedDef of GREENHOUSE_BED_LAYOUT) {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(bedDef.x, 0, bedDef.z);
    root.add(bedGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z - 0.58]), color: '#8C623D' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z + 0.58]), color: '#8C623D' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x - 0.82, 0.14, bedDef.z]), color: '#7D5534' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x + 0.82, 0.14, bedDef.z]), color: '#7D5534' },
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

    const { cropMeshes, boostGlowMesh } = buildCropVisualMeshes(decorMat, springWaterMat, trackGeo);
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

  // 8–10. Three Washable Botanical Porcelain Curio Teacups (50/50 edge-to-edge UV split -> 100% camera-reachable!)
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

  const addBotanicalCurio = (surfaceId: string, x: number, z: number, cupColor: string, plinthColor: string): void => {
    const curioGroup = new THREE.Group();
    curioGroup.position.set(x, 0, z);
    root.add(curioGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.38, 0.62, 12), [x, 0.31, z]), color: plinthColor },
      { geometry: transformGeometry(new THREE.LatheGeometry(curioCupStaticProfile, 12, Math.PI * 0.5, Math.PI), [x, 0, z]), color: cupColor },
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
    for (let i = 0; i < sUv1.count; i += 1) {
      sUv1.setXY(i, sUv1.getX(i) * 0.5, sUv1.getY(i));
    }

    const bowlGeo = new THREE.LatheGeometry(curioCupWashableProfile, 16, -Math.PI * 0.5, Math.PI);
    ensureWashUv1(bowlGeo);
    const bUv1 = bowlGeo.getAttribute('uv1');
    for (let i = 0; i < bUv1.count; i += 1) {
      bUv1.setXY(i, 0.5 + bUv1.getX(i) * 0.5, bUv1.getY(i));
    }

    registerWashable(surfaceId, mergeStaticGeometries([saucerGeo, bowlGeo]), curioGroup, {
      color: cupColor,
      map: textures.ceramicGlaze,
      roughness: 0.32,
    }, 0.7);
  };

  addBotanicalCurio('greenhouse:curio_skylight', -2.75, -2.55, '#A6DFB4', '#DCD1BC');
  addBotanicalCurio('greenhouse:curio_lantern', 6.55, -1.55, '#FBE498', '#9E734A');
  addBotanicalCurio('greenhouse:curio_birch', -5.45, 3.85, '#EDE6D4', '#CFC5B2');

  // 11. `greenhouse:briar_bench` (small 32×32, wood, roast_grime) — Cosy Briar Woods Garden Bench!
  {
    const benchGroup = new THREE.Group();
    benchGroup.position.set(0.0, 0, 4.45);
    root.add(benchGroup);

    const benchParts: WashableSubPart[] = buildVisibleBoxParts({
      width: 1.95,
      height: 0.16,
      depth: 0.72,
      offsetY: 0.48,
      faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
      uvScale: 1.0,
    });
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.95, 0.46, 0.1), [0.0, 0.74, 4.14]), color: '#8C5E3A' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.12, 0.46, 0.64), [-0.82, 0.23, 4.45]), color: '#7D5232' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.12, 0.46, 0.64), [0.82, 0.23, 4.45]), color: '#7D5232' },
    );

    registerWashable('greenhouse:briar_bench', mergeWashableParts(benchParts), benchGroup, {
      color: '#DFB682',
      map: textures.butcherBlock,
      roughness: 0.72,
    }, 0.95);
  }

  // 3 Bram Sticky Note Relays (`note:greenhouse_*`)!
  const stickyNoteAnchors: ReadonlyArray<{ readonly id: string; readonly label: string; readonly x: number; readonly z: number }> = [
    { id: 'note:greenhouse_recipe', label: "Read Pip & Bram's Recipe Card Note", x: 1.85, z: -1.75 },
    { id: 'note:greenhouse_steam', label: "Read Bram's Steam-Wand Sticky-Note", x: 3.15, z: -1.35 },
    { id: 'note:greenhouse_whisk', label: "Read Bram's Whisk-Spinner Sticky-Note", x: -4.25, z: 0.25 },
  ];
  for (const note of stickyNoteAnchors) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.07, 1.05, 8), [note.x, 0.52, note.z]), color: '#8C623D' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 0.32, 0.08), [note.x, 1.05, note.z + 0.04], [0, 0, 0.06]), color: '#FFF08A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 8, 6), [note.x + 0.1, 1.28, note.z]), color: '#E0AF4E' },
    );
  }

  // Merge ALL static Greenhouse props into 1 draw call!
  const staticDecorMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticDecorParts)), decorMat);
  staticDecorMesh.castShadow = true;
  staticDecorMesh.receiveShadow = true;
  root.add(staticDecorMesh);

  // -------------------------------------------------------------------------
  // 3. Creatures #9–12 in Mossglass Greenhouse (Washable when grimy, hidden once rescued!)
  // -------------------------------------------------------------------------
  interface GreenhouseCreatureSlot {
    readonly id: CreatureId;
    readonly anchor: THREE.Vector3;
    readonly rig: WashableCreatureRig;
    rescued: boolean;
  }
  const creatureSpecs: ReadonlyArray<{ readonly id: CreatureId; readonly anchor: THREE.Vector3 }> = [
    { id: 'barn_owlet', anchor: new THREE.Vector3(-2.45, 0, -0.55) },
    { id: 'red_squirrel', anchor: new THREE.Vector3(-4.15, 0, 2.85) },
    { id: 'moss_tortoise', anchor: new THREE.Vector3(2.45, 0, 0.15) },
    { id: 'woodland_fox', anchor: new THREE.Vector3(2.85, 0, 4.15) },
  ];
  const creatures = new Map<CreatureId, GreenhouseCreatureSlot>();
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
  const roomBounds = { minX: -8.25, maxX: 8.25, minZ: -5.0, maxZ: 5.85 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'grand_dome', minX: -2.4, maxX: 2.4, minZ: -6.8, maxZ: -2.1 },
    { id: 'fern_pavilion', minX: -7.0, maxX: -3.7, minZ: -5.15, maxZ: -2.6 },
    { id: 'canopy_ropeway', minX: -7.6, maxX: -5.6, minZ: -0.6, maxZ: 1.5 },
  ];

  const pois: KitchenPoi[] = [
    {
      kind: 'greenhouse_canopy_shortcut',
      label: 'Ride Canopy Rope-Way Shortcut to Farmstead Yard',
      position: new THREE.Vector3(-5.25, 0.9, 0.45),
      radius: 1.9,
      targetId: 'farmstead_yard',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Steamed Glass',
      position: new THREE.Vector3(-7.25, 0.8, 3.75),
      radius: 1.9,
      targetId: 'shrine_steamed_glass',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Whirling Brush',
      position: new THREE.Vector3(6.4, 0.7, 3.95),
      radius: 1.9,
      targetId: 'shrine_whirling_brush',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Lantern Grove',
      position: new THREE.Vector3(7.45, 0.8, -3.4),
      radius: 1.95,
      targetId: 'shrine_lantern_grove',
    },
    ...GREENHOUSE_BED_LAYOUT.map((b) => ({
      kind: 'yard_bed' as const,
      label: 'Exotic Glasshouse Bed',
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

  const spawnDefault = new THREE.Vector3(0.0, 0, 1.1);
  const spawnDefaultYaw = Math.PI;
  const spawnFromShrine7 = new THREE.Vector3(-5.65, 0, 3.75);
  const spawnFromShrine8 = new THREE.Vector3(4.9, 0, 3.95);
  const spawnFromShrine9 = new THREE.Vector3(6.2, 0, -2.1);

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
    spawnFromShrine7,
    spawnFromShrine8,
    spawnFromShrine9,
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
      if (entry && !surfaceId.startsWith('greenhouse:bed_') && surfaceId !== 'greenhouse:gravy_geyser') {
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

      // Flutter pastel butterflies around Grand Glasshouse Dome once spotless!
      const domeClean = (surfaces.get('greenhouse:grand_dome')?.handle.getCleanRatio() ?? 0) >= 0.95;
      butterflyGroup.visible = domeClean;
      if (domeClean) {
        for (let i = 0; i < butterflies.length; i += 1) {
          const a = elapsed * (1.1 + i * 0.14) + i * 1.05;
          const r = 1.45 + (i % 3) * 0.55;
          butterflies[i].position.set(
            Math.cos(a) * r,
            Math.sin(elapsed * 2.8 + i) * 0.42 * m,
            Math.sin(a) * (r * 0.65),
          );
          butterflies[i].rotation.y = -a;
        }
      }

      // Spin Clockwork Apiary brass gear once clean!
      if ((surfaces.get('greenhouse:clockwork_apiary')?.handle.getCleanRatio() ?? 0) >= 0.95) {
        apiaryGear.rotation.z -= dt * 1.2 * m;
      }

      // Calm Gravy-Geyser into sparkling turquoise mineral spring once clean!
      geyserWaterDisc.visible = (surfaces.get('greenhouse:gravy_geyser')?.handle.getCleanRatio() ?? 0) >= 0.95;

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
