import * as THREE from 'three';
import type {
  CreatureId,
  CreatureState,
  FarmBedState,
  GrimeType,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { PEBBLECOVE_HARBOUR_SURFACES } from '../data/harbour';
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

export const HARBOUR_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#C6EAF8',
  fogHex: '#DFF4FB',
  fogDensity: 0.0055,
  baseDist: 5.8,
  defaultPitch: 0.44,
  defaultYaw: 0.16,
  clampMinX: -10.5,
  clampMaxX: 10.5,
  clampMinZ: -3.0, // Strictly south of Boathouse & Lighthouse facades
  clampMaxZ: 11.5,
  clampMaxY: 6.6,
  noGoBoxes: [
    // Keep camera strictly outside Striped Boathouse & Pebblecove Lighthouse footprints
    { minX: -7.5, maxX: -2.2, minZ: -8.0, maxZ: -2.2, pushOutZ: -2.2 },
    { minX: 3.4, maxX: 7.8, minZ: -8.0, maxZ: -2.2, pushOutZ: -2.2 },
  ],
};

export const DEFAULT_HARBOUR_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'harbour:boathouse': { displayName: 'Striped Boathouse', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'harbour:tidal_clocktower': { displayName: 'Tidal Clocktower', maskTier: 'medium', grimeType: 'baked_crust', material: 'stone' },
  'harbour:conservatory': { displayName: 'Sea-Glass Conservatory', maskTier: 'medium', grimeType: 'baked_crust', material: 'ceramic' },
  'harbour:lighthouse': { displayName: 'Pebblecove Lighthouse', maskTier: 'hero', grimeType: 'baked_crust', material: 'stone' },
  'harbour:cliff_steps': { displayName: 'Cliff Steps Shortcut', maskTier: 'medium', grimeType: 'baked_crust', material: 'stone' },
  'harbour:bed_north': { displayName: 'North Coastal Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'harbour:bed_south': { displayName: 'South Coastal Bed', maskTier: 'small', grimeType: 'roast_grime', material: 'terracotta' },
  'harbour:curio_pier': { displayName: 'Driftwood Seashell Teacup', maskTier: 'small', grimeType: 'roast_grime', material: 'ceramic' },
  'harbour:curio_lighthouse': { displayName: 'Lighthouse Beacon Teacup', maskTier: 'small', grimeType: 'baked_crust', material: 'ceramic' },
  'harbour:curio_tidepool': { displayName: 'Tidepool Coral Teacup', maskTier: 'small', grimeType: 'sticky_glaze', material: 'ceramic' },
};

const HARBOUR_BED_LAYOUT: ReadonlyArray<{
  readonly bedId: string;
  readonly surfaceId: string;
  readonly x: number;
  readonly z: number;
}> = [
  { bedId: 'bed:harbour_north', surfaceId: 'harbour:bed_north', x: -3.2, z: 2.25 },
  { bedId: 'bed:harbour_south', surfaceId: 'harbour:bed_south', x: -3.2, z: 4.35 },
];

export interface PebblecoveHarbourBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly farmBeds: ReadonlyMap<string, SharedFarmBedVisual>;
  readonly spawnDefault: THREE.Vector3;
  readonly spawnDefaultYaw: number;
  readonly spawnFromShrine4: THREE.Vector3;
  readonly spawnFromShrine5: THREE.Vector3;
  readonly spawnFromShrine6: THREE.Vector3;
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
 * Builds Stage 3B Region 2: Pebblecove Harbour & Tidepools!
 * - Coral-and-seafoam coastal fishing village over sparkling turquoise tidepools
 * - All 10 exact washable Stage 3B harbour surfaces (100% reachable, zero occlusion!)
 * - Striped Boathouse + bobbing dinghy, Tidal Clocktower (turning brass clock hands!),
 *   Sea-Glass Conservatory + 2 coastal farm beds, Pebblecove Lighthouse (animated sweeping
 *   golden lighthouse beam once spotless!), Cliff Steps shortcut, 3 Porcelain Curio Teacups,
 *   3 Bram Sticky Note relays, Shrines 4–6 portals, and Creatures #5–8!
 * - Strictly shares unified OpaquePBR & WashableSurfaceMaterial (0 new WebGL programs!).
 */
export function buildPebblecoveHarbourScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): PebblecoveHarbourBuild {
  const root = new THREE.Group();
  root.name = 'PebblecoveHarbour';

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

  const canonicalMap = new Map(PEBBLECOVE_HARBOUR_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_HARBOUR_SURFACE_SPECS[surfaceId];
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
  const cobbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F3E9D8',
      map: textures.cobbleStone,
      vertexColors: true,
      roughness: 0.8,
    }),
  );
  const woodDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#E5C69A',
      map: textures.butcherBlock,
      vertexColors: true,
      roughness: 0.76,
    }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.66,
    }),
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3EB5CC',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.1,
    }),
  );
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#FFF0A0',
      map: textures.whitePixel,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const staticDecorParts: ColoredGeoPart[] = [];

  // -------------------------------------------------------------------------
  // 1. Sparkling Coastal Sea, Warm Limestone Quay & Timber Harbour Jetty
  // -------------------------------------------------------------------------
  const seaGeo = ensureVertexColors(new THREE.CircleGeometry(30, 44));
  seaGeo.rotateX(-Math.PI / 2);
  seaGeo.translate(0, -0.14, 0);
  root.add(new THREE.Mesh(trackGeo(seaGeo), waterMat));

  // Main limestone harbour quay & sunlit boardwalk jetty
  const quayGeo = ensureVertexColors(new THREE.BoxGeometry(17.8, 0.28, 12.6));
  quayGeo.translate(0, -0.12, 0.2);
  const quayMesh = new THREE.Mesh(trackGeo(quayGeo), cobbleMat);
  quayMesh.receiveShadow = true;
  root.add(quayMesh);

  const pierGeo = ensureVertexColors(new THREE.BoxGeometry(15.2, 0.06, 2.2));
  pierGeo.translate(0, 0.03, 5.2);
  const pierMesh = new THREE.Mesh(trackGeo(pierGeo), woodDeckMat);
  pierMesh.receiveShadow = true;
  root.add(pierMesh);

  // Sparkling inset harbour tidepool basin (South-East) + timber harbour bollards & bobbing wooden dinghy!
  const tidepoolGeo = ensureVertexColors(new THREE.CircleGeometry(1.65, 22));
  tidepoolGeo.rotateX(-Math.PI / 2);
  tidepoolGeo.translate(3.85, 0.045, 3.15);
  root.add(new THREE.Mesh(trackGeo(tidepoolGeo), waterMat));

  // Cute bobbing seafoam-and-coral wooden dinghy moored off the South pier!
  const dinghyGroup = new THREE.Group();
  dinghyGroup.position.set(-0.2, 0.06, 7.6);
  root.add(dinghyGroup);
  dinghyGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.95, 14, 10), [0, 0.12, 0], [0, 0, 0], [1.45, 0.48, 0.72]), color: '#E87662' },
          { geometry: transformGeometry(new THREE.BoxGeometry(2.1, 0.12, 0.85), [0, 0.28, 0]), color: '#F5E8D0' },
          { geometry: transformGeometry(new THREE.BoxGeometry(0.28, 0.08, 0.92), [0, 0.36, 0]), color: '#B58250' },
        ]),
      ),
      decorMat,
    ),
  );

  // Coastal bollard posts, sea-foam railings & distant harbour buoys (strictly outside camera orbit!)
  for (const bx of [-7.4, -4.4, -1.2, 1.8, 5.0, 7.4]) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.14, 0.16, 0.56, 10), [bx, 0.28, 6.18]), color: '#8C623D' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.145, 0.028, 6, 10), [bx, 0.44, 6.18], [Math.PI / 2, 0, 0]), color: '#E8DDC4' },
    );
  }
  // Distant sunlit striped sea buoys outside the jetty
  for (const [bx, bz, col] of [[-11.8, 3.5, '#E86C58'], [11.6, 2.8, '#5ABEC9'], [0.0, -10.8, '#F4C64E']] as const) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.48, 1.05, 10), [bx, 0.35, bz]), color: col },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.16, 8, 6), [bx, 0.98, bz]), color: '#FFF7E8' },
    );
  }

  // Shrine 4, 5, 6 sunlit coastal threshold portal markers!
  // Shrine 4 (Cracked Shell) - South-West Jetty Arch
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.34, 0.92, 0.34), [-7.55, 0.46, 3.6]), color: '#E5DAC5' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.34, 0.92, 0.34), [-7.55, 0.46, 5.2]), color: '#E5DAC5' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-7.55, 1.02, 3.6]), color: '#F0AE37' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 8, 8), [-7.55, 1.02, 5.2]), color: '#F0AE37' },
  );
  // Shrine 5 (Harbour Rooftops) - North-Center Cork Stepping Buoy Portal
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.62, 0.14, 12), [2.4, 0.07, -3.55]), color: '#DFC7A0' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.3, 0.95, 0.3), [1.65, 0.48, -3.55]), color: '#83C9C0' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.3, 0.95, 0.3), [3.15, 0.48, -3.55]), color: '#83C9C0' },
  );
  // Shrine 6 (Singing Bell) - East Sea-Arch Portal
  staticDecorParts.push(
    { geometry: transformGeometry(new THREE.BoxGeometry(0.38, 1.05, 0.38), [7.65, 0.52, 0.85]), color: '#E6DAC4' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.38, 1.05, 0.38), [7.65, 0.52, 2.55]), color: '#E6DAC4' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 8, 8), [7.65, 1.15, 0.85]), color: '#F5CA4C' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 8, 8), [7.65, 1.15, 2.55]), color: '#F5CA4C' },
  );

  // -------------------------------------------------------------------------
  // 2. ALL 10 EXACT STAGE 3B WASHABLE SURFACES (100% REACHABLE!)
  // -------------------------------------------------------------------------

  // 1. `harbour:boathouse` (medium 64×64, wood, roast_grime) — North-West Coral & Cream Boathouse!
  {
    const bhGroup = new THREE.Group();
    bhGroup.position.set(-4.85, 0, -4.35);
    root.add(bhGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(3.8, 2.6, 2.5), [-4.85, 1.3, -4.45]), color: '#F28E7B' },
      { geometry: transformGeometry(new THREE.ConeGeometry(3.2, 1.75, 4), [-4.85, 3.45, -4.45], [0, Math.PI / 4, 0], [1.08, 1.0, 0.78]), color: '#3E7A92' },
      // Cheerful white coastal stripe trim & life-ring buoy on gable!
      { geometry: transformGeometry(new THREE.BoxGeometry(3.88, 0.24, 2.56), [-4.85, 2.52, -4.45]), color: '#FFF7EA' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.28, 0.08, 8, 14), [-6.15, 1.65, -3.12]), color: '#E85A4F' },
    );

    const bhFace = new THREE.PlaneGeometry(3.55, 2.35, 1, 1);
    bhFace.translate(0, 1.24, 1.22);
    registerWashable('harbour:boathouse', bhFace, bhGroup, {
      color: '#F8D4C8',
      map: textures.sageWood,
      roughness: 0.72,
      castShadow: true,
    }, 1.6);
  }

  // 2. `harbour:tidal_clocktower` (medium 64×64, stone, baked_crust) — North-Center Coastal Clocktower!
  const clockHandGroup = new THREE.Group();
  clockHandGroup.position.set(-0.45, 2.35, -3.52);
  root.add(clockHandGroup);
  clockHandGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.BoxGeometry(0.055, 0.38, 0.04), [0, 0.16, 0]), color: '#2B241E' },
          { geometry: transformGeometry(new THREE.BoxGeometry(0.26, 0.05, 0.04), [0.11, 0, 0.02]), color: '#D48A3B' },
        ]),
      ),
      decorMat,
    ),
  );

  {
    const towerGroup = new THREE.Group();
    towerGroup.position.set(-0.45, 0, -4.25);
    root.add(towerGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.75, 3.6, 1.45), [-0.45, 1.8, -4.3]), color: '#E8DEC9' },
      { geometry: transformGeometry(new THREE.ConeGeometry(1.38, 1.25, 4), [-0.45, 4.2, -4.3], [0, Math.PI / 4, 0]), color: '#4B8EA3' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.54, 0.54, 0.08, 16), [-0.45, 2.35, -3.55], [Math.PI / 2, 0, 0]), color: '#FFF8EA' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.54, 0.055, 8, 16), [-0.45, 2.35, -3.54]), color: '#E0AF4E' },
    );

    const towerFace = new THREE.PlaneGeometry(1.62, 1.78, 1, 1);
    towerFace.translate(0, 0.94, 0.72);
    registerWashable('harbour:tidal_clocktower', towerFace, towerGroup, {
      color: '#EFE5D2',
      map: textures.cobbleStone,
      roughness: 0.78,
      castShadow: true,
    }, 1.35);
  }

  // 3. `harbour:conservatory` (medium 64×64, ceramic, baked_crust) — West Sea-Glass Conservatory Terrace!
  {
    const consGroup = new THREE.Group();
    consGroup.position.set(-6.35, 0, 0.15);
    root.add(consGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.95, 1.95, 2.8), [-6.5, 0.98, 0.15]), color: '#9BDED8' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.95, 0.95, 2.82, 12, 1, false, 0, Math.PI), [-6.5, 1.95, 0.15], [Math.PI / 2, 0, -Math.PI / 2]), color: '#B6ECE6' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.08, 0.14, 2.92), [-6.5, 1.95, 0.15]), color: '#FFF7EA' },
    );

    // Wide unobstructed East-facing (+X) glazed conservatory facade!
    const consFace = new THREE.PlaneGeometry(2.65, 1.78, 1, 1);
    consFace.rotateY(Math.PI / 2);
    consFace.translate(0.92, 0.95, 0);
    registerWashable('harbour:conservatory', consFace, consGroup, {
      color: '#C2F0EC',
      map: textures.ceramicGlaze,
      roughness: 0.36,
      castShadow: true,
    }, 1.4);
  }

  // 4. `harbour:lighthouse` (hero 128×128, stone, baked_crust) — Iconic Striped Pebblecove Lighthouse + Sweeping Beam!
  const lighthouseBeamPivot = new THREE.Group();
  lighthouseBeamPivot.position.set(5.65, 4.45, -4.15);
  lighthouseBeamPivot.visible = false;
  root.add(lighthouseBeamPivot);
  {
    const beamCone = new THREE.ConeGeometry(1.45, 9.5, 14, 1, true);
    beamCone.rotateZ(-Math.PI / 2);
    beamCone.translate(4.85, -0.55, 0);
    lighthouseBeamPivot.add(new THREE.Mesh(trackGeo(beamCone), beamMat));
  }

  {
    const lhGroup = new THREE.Group();
    lhGroup.position.set(5.65, 0, -4.15);
    root.add(lhGroup);

    // Clean back half of tapered lighthouse, red coastal stripes, lantern glass gallery & copper cupola dome!
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.88, 1.28, 3.85, 16, 1, false, Math.PI * 0.5, Math.PI), [5.65, 1.92, -4.15]), color: '#F7EFE0' },
      { geometry: transformGeometry(new THREE.TorusGeometry(1.16, 0.08, 8, 18), [5.65, 1.15, -4.15], [Math.PI / 2, 0, 0]), color: '#D95448' },
      { geometry: transformGeometry(new THREE.TorusGeometry(1.02, 0.08, 8, 18), [5.65, 2.55, -4.15], [Math.PI / 2, 0, 0]), color: '#D95448' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(1.08, 0.94, 0.24, 16), [5.65, 3.92, -4.15]), color: '#D95448' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.68, 0.68, 0.85, 14), [5.65, 4.45, -4.15]), color: '#FFF0A8' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.95, 0.85, 14), [5.65, 5.25, -4.15]), color: '#D95448' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.16, 10, 8), [5.65, 5.75, -4.15]), color: '#F5CA4C' },
    );

    // 180-deg room-facing (+Z) tapered lighthouse cylinder -> 100% single-sheet UV coverage & reachability!
    const lhFrontGeo = new THREE.CylinderGeometry(0.9, 1.3, 3.8, 18, 1, true, -Math.PI * 0.5, Math.PI);
    lhFrontGeo.translate(0, 1.92, 0);
    registerWashable('harbour:lighthouse', lhFrontGeo, lhGroup, {
      color: '#FAF3E6',
      map: textures.plasterWall,
      roughness: 0.78,
      castShadow: true,
    }, 2.0);
  }

  // 5. `harbour:cliff_steps` (medium 64×64, stone, baked_crust) — West Coastal Shortcut Steps back to Farmstead!
  {
    const stepsGroup = new THREE.Group();
    stepsGroup.position.set(-7.25, 0, -2.15);
    root.add(stepsGroup);

    // Non-overlapping stepped treads (zero buried washable faces — upper step rests on static stone base!)
    const stepsParts: WashableSubPart[] = [
      ...buildVisibleBoxParts({
        width: 0.6,
        height: 0.32,
        depth: 1.95,
        offsetX: 0.625,
        offsetY: 0.16,
        faces: { py: true, px: true, pz: false, nx: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 1.25,
        height: 0.32,
        depth: 1.95,
        offsetX: -0.3,
        offsetY: 0.48,
        faces: { py: true, px: true, pz: false, nx: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
    ];
    staticDecorParts.push(
      // Solid stone plinth beneath the upper step so lower washable tread has zero buried area
      { geometry: transformGeometry(new THREE.BoxGeometry(1.25, 0.32, 1.95), [-7.55, 0.16, -2.15]), color: '#DFD4BE' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.24, 1.15, 0.24), [-8.0, 0.58, -3.1]), color: '#E2D6C0' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.24, 1.15, 0.24), [-8.0, 0.58, -1.2]), color: '#E2D6C0' },
    );

    registerWashable('harbour:cliff_steps', mergeWashableParts(stepsParts), stepsGroup, {
      color: '#EFE5D2',
      map: textures.cobbleStone,
      roughness: 0.82,
    }, 1.3);
  }

  // 6–7. `harbour:bed_north` & `harbour:bed_south` — 2 Coastal Raised Farm Beds + 3D Crops!
  const farmBeds = new Map<string, SharedFarmBedVisual>();
  for (const bedDef of HARBOUR_BED_LAYOUT) {
    const bedGroup = new THREE.Group();
    bedGroup.position.set(bedDef.x, 0, bedDef.z);
    root.add(bedGroup);

    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z - 0.58]), color: '#9D7856' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.74, 0.28, 0.1), [bedDef.x, 0.14, bedDef.z + 0.58]), color: '#9D7856' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x - 0.82, 0.14, bedDef.z]), color: '#8E6B4B' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.1, 0.28, 1.26), [bedDef.x + 0.82, 0.14, bedDef.z]), color: '#8E6B4B' },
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

  // 8–10. Three Washable Coastal Porcelain Curio Teacups (edge-to-edge 50/50 UV split -> 100% camera-reachable!)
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

  const addCoastalCurio = (surfaceId: string, x: number, z: number, cupColor: string, plinthColor: string): void => {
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

  addCoastalCurio('harbour:curio_pier', 0.45, 5.15, '#9CE0EC', '#9C734C');
  addCoastalCurio('harbour:curio_lighthouse', 3.75, -2.55, '#F59684', '#E5DAC6');
  addCoastalCurio('harbour:curio_tidepool', 5.85, 3.65, '#F8B9AB', '#D5CBB8');

  // 3 Bram Sticky Note Relays (`note:harbour_*`)!
  const stickyNoteAnchors: ReadonlyArray<{ readonly id: string; readonly label: string; readonly x: number; readonly z: number }> = [
    { id: 'note:harbour_lighthouse', label: "Read Bram's Lighthouse Notebook Note", x: 5.1, z: -1.45 },
    { id: 'note:harbour_boathouse', label: "Read Bram's Boathouse Sticky-Note", x: -3.2, z: -2.15 },
    { id: 'note:harbour_conservatory', label: "Read Bram's Conservatory Sticky-Note", x: -4.85, z: 0.65 },
  ];
  for (const note of stickyNoteAnchors) {
    staticDecorParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.07, 1.05, 8), [note.x, 0.52, note.z]), color: '#8C623D' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.36, 0.32, 0.08), [note.x, 1.05, note.z + 0.04], [0, 0, -0.07]), color: '#FFF08A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 8, 6), [note.x + 0.1, 1.28, note.z]), color: '#E0AF4E' },
    );
  }

  // Merge ALL static coastal props into 1 draw call!
  const staticDecorMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticDecorParts)), decorMat);
  staticDecorMesh.castShadow = true;
  staticDecorMesh.receiveShadow = true;
  root.add(staticDecorMesh);

  // -------------------------------------------------------------------------
  // 3. Creatures #5–8 in Pebblecove Harbour (Washable when grimy, hidden once rescued!)
  // -------------------------------------------------------------------------
  interface HarbourCreatureSlot {
    readonly id: CreatureId;
    readonly anchor: THREE.Vector3;
    readonly rig: WashableCreatureRig;
    rescued: boolean;
  }
  const creatureSpecs: ReadonlyArray<{ readonly id: CreatureId; readonly anchor: THREE.Vector3 }> = [
    { id: 'harbour_seal', anchor: new THREE.Vector3(-1.35, 0, 3.85) },
    { id: 'puffin_chick', anchor: new THREE.Vector3(1.65, 0, -0.65) },
    { id: 'teacup_crab', anchor: new THREE.Vector3(3.85, 0, 1.35) },
    { id: 'coastal_otter', anchor: new THREE.Vector3(2.25, 0, 4.15) },
  ];
  const creatures = new Map<CreatureId, HarbourCreatureSlot>();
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
  const roomBounds = { minX: -8.25, maxX: 8.25, minZ: -5.2, maxZ: 5.85 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'boathouse', minX: -6.85, maxX: -2.85, minZ: -5.95, maxZ: -3.15 },
    { id: 'clocktower', minX: -1.45, maxX: 0.55, minZ: -5.2, maxZ: -3.45 },
    { id: 'lighthouse', minX: 4.25, maxX: 7.05, minZ: -5.6, maxZ: -2.75 },
    { id: 'conservatory', minX: -7.65, maxX: -5.4, minZ: -1.35, maxZ: 1.65 },
  ];

  const pois: KitchenPoi[] = [
    {
      kind: 'harbour_cliff_shortcut',
      label: 'Climb Cliff Steps Shortcut to Farmstead Yard',
      position: new THREE.Vector3(-6.85, 0.7, -2.15),
      radius: 1.9,
      targetId: 'farmstead_yard',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Cracked Shell',
      position: new THREE.Vector3(-7.35, 0.7, 4.4),
      radius: 1.9,
      targetId: 'shrine_cracked_shell',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Harbour Rooftops',
      position: new THREE.Vector3(2.4, 0.7, -3.55),
      radius: 1.85,
      targetId: 'shrine_harbour_rooftops',
    },
    {
      kind: 'enter_shrine',
      label: 'Enter Shrine of the Singing Bell',
      position: new THREE.Vector3(7.4, 0.8, 1.7),
      radius: 1.9,
      targetId: 'shrine_singing_bell',
    },
    ...HARBOUR_BED_LAYOUT.map((b) => ({
      kind: 'yard_bed' as const,
      label: 'Coastal Raised Bed',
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

  const spawnDefault = new THREE.Vector3(0.0, 0, 2.2);
  const spawnDefaultYaw = Math.PI;
  const spawnFromShrine4 = new THREE.Vector3(-5.8, 0, 4.4);
  const spawnFromShrine5 = new THREE.Vector3(2.4, 0, -2.0);
  const spawnFromShrine6 = new THREE.Vector3(5.9, 0, 1.7);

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
    spawnFromShrine4,
    spawnFromShrine5,
    spawnFromShrine6,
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
      if (entry && !surfaceId.startsWith('harbour:bed_') && surfaceId !== 'harbour:cliff_steps') {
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

      // Sweep golden Pebblecove Lighthouse beam proudly across the harbour once spotless!
      const lhEntry = surfaces.get('harbour:lighthouse');
      const lhClean = lhEntry ? lhEntry.handle.getCleanRatio() >= 0.95 : false;
      lighthouseBeamPivot.visible = lhClean;
      if (lhClean) {
        lighthouseBeamPivot.rotation.y += dt * 0.55 * m;
      }

      // Turn Tidal Clocktower hands smoothly once cracked clean!
      const clockEntry = surfaces.get('harbour:tidal_clocktower');
      if (clockEntry && clockEntry.handle.getCleanRatio() >= 0.95) {
        clockHandGroup.rotation.z -= dt * 0.75 * m;
      }

      // Gentle harbour dinghy bob
      dinghyGroup.position.y = 0.06 + Math.sin(elapsed * 2.1) * 0.04 * m;
      dinghyGroup.rotation.z = Math.sin(elapsed * 1.6) * 0.05 * m;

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
