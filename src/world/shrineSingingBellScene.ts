import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_SINGING_BELL_SURFACES } from '../data/harbour';
import type { KitchenTextureLibrary } from '../render/textures';
import { createWashableSurface } from '../render/washableMaterial';
import type {
  KitchenObstacleBox,
  KitchenPoi,
  KitchenSurfaceConfigOverride,
  KitchenSurfaceEntry,
} from './kitchenScene';
import {
  applyWarmVertexAo,
  ensureVertexColors,
  ensureWashUv1,
  findWorldPointForWashUv,
  mergeColoredGeometries,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';
import type { ZoneCameraProfile } from './zoneTypes';

export const SHRINE_SINGING_BELL_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#EAEFF6',
  fogHex: '#F0F4F9',
  fogDensity: 0.0085,
  baseDist: 5.3,
  defaultPitch: 0.35,
  defaultYaw: 0.0,
  clampMinX: -5.4,
  clampMaxX: 5.4,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 5.0,
};

export const DEFAULT_SHRINE6_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine6:tower_base': { displayName: 'Model Lighthouse Base', maskTier: 'medium', grimeType: 'baked_crust', material: 'stone' },
  'shrine6:tower_balcony': { displayName: 'Lighthouse Timber Balcony', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'shrine6:brass_fogbell': { displayName: 'Singing Brass Fog-Bell', maskTier: 'medium', grimeType: 'baked_crust', material: 'copper' },
};

export interface ShrineSingingBellBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly spawnPoint: THREE.Vector3;
  readonly spawnYaw: number;
  readonly charmPosition: THREE.Vector3;
  syncShrineState(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void;
  triggerCharmCelebration(): void;
  triggerSurfaceBounce(surfaceId: string): void;
  findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean;
  reuploadAllMasksToGpu(): void;
  update(dtSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

/**
 * Builds Stage 3B Shrine #6: Shrine of the Singing Bell (`shrine_singing_bell`)!
 * - Sunlit miniature model-lighthouse bell sanctuary: crack Baked Crust off the tower base
 *   & gleaming suspended Brass Fog-Bell, soak Sticky Glaze off the timber gallery balcony,
 *   and watch the bell swing & toll as Golden Kettle Charm #6 lowers onto the pedestal!
 */
export function buildShrineSingingBellScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineSingingBellBuild {
  const root = new THREE.Group();
  root.name = 'ShrineSingingBell';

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

  const canonicalMap = new Map(SHRINE_SINGING_BELL_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE6_SURFACE_SPECS[surfaceId];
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
    matOpts: { color?: THREE.ColorRepresentation; map?: THREE.Texture | null; roughness?: number; metalness?: number },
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
      roughness: matOpts.roughness ?? 0.65,
      metalness: matOpts.metalness ?? 0.1,
      organicBorder: false,
    });

    const mesh = new THREE.Mesh(geometry, handle.material);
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

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#EFE5D3', map: textures.cobbleStone, vertexColors: true, roughness: 0.82 }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.whitePixel, vertexColors: true, roughness: 0.66 }),
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F7CE54',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#E6A82E',
      emissiveIntensity: 0.5,
      metalness: 0.82,
      roughness: 0.2,
    }),
  );

  // Sunlit octagonal bell sanctuary floor
  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(5.8, 6.0, 0.22, 8));
  floorGeo.translate(0, -0.1, 0.6);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const staticParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.BoxGeometry(9.6, 1.85, 0.65), [0, 0.92, -3.75]), color: '#E2D5BE' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.65, 1.65, 7.6), [-4.95, 0.82, 0.1]), color: '#E2D5BE' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.65, 1.65, 7.6), [4.95, 0.82, 0.1]), color: '#E2D5BE' },
    // Low south return threshold stones (zero camera obstruction!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Model Lighthouse back wall & red-striped bell cupola roof
    { geometry: transformGeometry(new THREE.CylinderGeometry(1.18, 1.48, 1.55, 16, 1, false, Math.PI * 0.5, Math.PI), [0, 0.78, -2.55]), color: '#F5ECDC' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.14, 0.14, 1.65, 8), [-1.1, 2.75, -2.55]), color: '#D95448' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.14, 0.14, 1.65, 8), [1.1, 2.75, -2.55]), color: '#D95448' },
    { geometry: transformGeometry(new THREE.ConeGeometry(1.58, 1.05, 12), [0, 4.05, -2.55]), color: '#D95448' },
    // Central Charm #6 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, 0.35]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, 0.35]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 1. `shrine6:tower_base` — 180-deg room-facing (+Z) stone model-lighthouse base!
  {
    const baseGroup = new THREE.Group();
    baseGroup.position.set(0, 0, -2.55);
    root.add(baseGroup);
    const baseFront = new THREE.CylinderGeometry(1.2, 1.5, 1.52, 18, 1, true, -Math.PI * 0.5, Math.PI);
    baseFront.translate(0, 0.78, 0);
    registerWashable('shrine6:tower_base', baseFront, baseGroup, {
      color: '#FAF2E4',
      map: textures.plasterWall,
      roughness: 0.78,
    }, 1.4);
  }

  // 2. `shrine6:tower_balcony` — Wide curved Sticky-Glaze timber balcony rail!
  {
    const balcGroup = new THREE.Group();
    balcGroup.position.set(0, 1.65, -2.55);
    root.add(balcGroup);
    const balcFront = new THREE.CylinderGeometry(1.48, 1.42, 0.52, 18, 1, true, -Math.PI * 0.5, Math.PI);
    registerWashable('shrine6:tower_balcony', balcFront, balcGroup, {
      color: '#E5BD84',
      map: textures.butcherBlock,
      roughness: 0.68,
    }, 1.4);
  }

  // 3. `shrine6:brass_fogbell` — Suspended Sculpted Brass Fog-Bell that tolls when clean!
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 3.25, -2.25);
  root.add(bellPivot);
  {
    const bellStaticProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, -0.08),
      new THREE.Vector2(0.42, -0.42),
      new THREE.Vector2(0.62, -0.82),
      new THREE.Vector2(0.68, -0.92),
    ];
    // Outward-facing bell skirt ONLY (high overhead crown cap at y=3.25m lives on static cap!)
    const bellWashableProfile = [
      new THREE.Vector2(0.32, -0.08),
      new THREE.Vector2(0.42, -0.42),
      new THREE.Vector2(0.62, -0.82),
      new THREE.Vector2(0.68, -0.92),
    ];
    const bellCrownCap = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, -0.08),
    ];
    const bellFront = applyWarmVertexAo(
      new THREE.LatheGeometry(bellWashableProfile, 18, -Math.PI * 0.5, Math.PI),
      -0.92,
      -0.08,
      0.12,
    );
    registerWashable('shrine6:brass_fogbell', bellFront, bellPivot, {
      color: '#F2C14E',
      map: textures.hammeredCopper,
      metalness: 0.78,
      roughness: 0.24,
    }, 1.35);

    // Matching back half, overhead crown cap & brass clapper ball
    bellPivot.add(
      new THREE.Mesh(
        trackGeo(
          mergeColoredGeometries([
            { geometry: new THREE.LatheGeometry(bellStaticProfile, 12, Math.PI * 0.5, Math.PI), color: '#F2C14E' },
            { geometry: new THREE.LatheGeometry(bellCrownCap, 14), color: '#F2C14E' },
            { geometry: transformGeometry(new THREE.SphereGeometry(0.14, 10, 8), [0, -0.96, 0]), color: '#E0AF4E' },
          ]),
        ),
        decorMat,
      ),
    );
  }

  // Golden Kettle Charm #6 hovering over pedestal!
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.94, 0.35);
  root.add(charmGroup);
  charmGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.23, 14, 12), [0, 0, 0], [0, 0, 0], [1.1, 0.92, 1.1]), color: '#FFE066' },
          { geometry: transformGeometry(new THREE.TorusGeometry(0.19, 0.032, 8, 16, Math.PI), [0, 0.18, 0]), color: '#FFF2A8' },
          { geometry: transformGeometry(new THREE.ConeGeometry(0.072, 0.18, 8), [0.23, 0.04, 0], [0, 0, -0.95]), color: '#FFE880' },
        ]),
      ),
      goldMat,
    ),
  );

  const roomBounds = { minX: -4.25, maxX: 4.25, minZ: -1.1, maxZ: 4.55 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.42, maxZ: 1.12 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.35);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #6 (Singing Bell)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_singing_bell',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Pebblecove Harbour',
      position: new THREE.Vector3(0, 0.8, 4.35),
      radius: 1.9,
      targetId: 'pebblecove_harbour',
    },
  ];

  const spawnPoint = new THREE.Vector3(0, 0, 3.55);
  const spawnYaw = Math.PI;
  let shrineCompleted = false;
  let celebrationTimer = 0;
  let elapsed = 0;

  return {
    root,
    surfaces,
    washableMeshes,
    obstacles,
    roomBounds,
    pois,
    spawnPoint,
    spawnYaw,
    charmPosition,
    syncShrineState(state, cleanedSurfaceIds): void {
      const cleaned = new Set(cleanedSurfaceIds);
      const allClean =
        cleaned.has('shrine6:tower_base') &&
        cleaned.has('shrine6:tower_balcony') &&
        cleaned.has('shrine6:brass_fogbell');
      shrineCompleted = Boolean(state?.completed || allClean);
    },
    triggerCharmCelebration(): void {
      shrineCompleted = true;
      celebrationTimer = 2.0;
    },
    triggerSurfaceBounce(surfaceId): void {
      const entry = surfaces.get(surfaceId);
      if (entry) entry.bounceTimer = 0.65;
    },
    findDirtyWorldPoint(surfaceId, out, uvOverride): boolean {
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
    update(dtSec, reducedMotion): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      let cleanCount = 0;
      for (const entry of surfaces.values()) {
        entry.handle.update(dt);
        if (entry.handle.getCleanRatio() >= 0.95) cleanCount += 1;
      }

      const bellClean = (surfaces.get('shrine6:brass_fogbell')?.handle.getCleanRatio() ?? 0) >= 0.95;
      bellPivot.rotation.z = bellClean ? Math.sin(elapsed * 2.5) * 0.24 * m : 0;

      const unlocked = shrineCompleted || cleanCount === 3;
      const targetCharmY = unlocked ? 1.18 : 1.94;
      charmGroup.position.y += (targetCharmY - charmGroup.position.y) * Math.min(1, dt * 3.5);
      charmGroup.rotation.y += dt * (unlocked ? 1.85 : 0.55) * m;
      if (celebrationTimer > 0) {
        celebrationTimer = Math.max(0, celebrationTimer - dt);
        const s = 1 + Math.sin((1 - celebrationTimer / 2.0) * Math.PI) * 0.35 * m;
        charmGroup.scale.set(s, s, s);
        goldMat.emissiveIntensity = 1.3;
      } else {
        charmGroup.scale.set(1, 1, 1);
        goldMat.emissiveIntensity = unlocked ? 0.85 : 0.35;
      }
    },
    dispose(): void {
      for (const entry of surfaces.values()) entry.handle.dispose();
      surfaces.clear();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
