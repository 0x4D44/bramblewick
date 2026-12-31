import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import type { KitchenTextureLibrary } from '../render/textures';
import { createWashableSurface } from '../render/washableMaterial';
import type {
  KitchenObstacleBox,
  KitchenPoi,
  KitchenSurfaceConfigOverride,
  KitchenSurfaceEntry,
} from './kitchenScene';
import {
  ensureVertexColors,
  ensureWashUv1,
  findWorldPointForWashUv,
  makePolarWashableDisc,
  mergeColoredGeometries,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';
import type { ZoneCameraProfile } from './zoneTypes';

export const SHRINE_FOUR_WINDS_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#DCEEF9',
  fogHex: '#EAF5FC',
  fogDensity: 0.008,
  baseDist: 5.3,
  defaultPitch: 0.36,
  defaultYaw: 0.0,
  clampMinX: -5.4,
  clampMaxX: 5.4,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 4.9,
};

export const DEFAULT_SHRINE10_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine10:vane_north': { displayName: 'North Alpine Windmill Vane', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'shrine10:vane_south': { displayName: 'South Alpine Windmill Vane', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'shrine10:wind_bell': { displayName: 'Highland Copper Wind-Bell', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'copper' },
};

export interface ShrineFourWindsBuild {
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
 * Builds Stage 3D Shrine #10: Shrine of the Four Winds (`shrine_four_winds`)!
 * - Sunlit alpine breeze terrace with twin spinning polar-UV wooden pinwheel vanes &
 *   a swaying Highland Copper Wind-Bell awarding Golden Kettle Charm #10!
 */
export function buildShrineFourWindsScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineFourWindsBuild {
  const root = new THREE.Group();
  root.name = 'ShrineFourWinds';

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
    const base = DEFAULT_SHRINE10_SURFACE_SPECS[surfaceId];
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
    matOpts: { color?: THREE.ColorRepresentation; map?: THREE.Texture | null; roughness?: number; metalness?: number },
    celebrationRadius = 1.15,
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
      metalness: matOpts.metalness ?? 0.08,
      organicBorder: false,
    });

    const mesh = new THREE.Mesh(geometry, handle.material);
    mesh.receiveShadow = true;
    mesh.name = `washable:${surfaceId}`;
    mesh.userData.surfaceId = surfaceId;
    propGroup.add(mesh);

    geometry.computeBoundingBox();
    const worldCenter = new THREE.Vector3();
    if (geometry.boundingBox) geometry.boundingBox.getCenter(worldCenter);
    worldCenter.add(propGroup.position);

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
    new THREE.MeshStandardMaterial({ color: '#EFEAE0', map: textures.cobbleStone, vertexColors: true, roughness: 0.82 }),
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

  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(5.9, 6.1, 0.22, 10));
  floorGeo.translate(0, -0.1, 0.6);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const staticParts: ColoredGeoPart[] = [
    // Low south return threshold stones
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Windmill masts & central bell arch
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.16, 0.22, 2.5, 10), [-2.65, 1.25, -2.55]), color: '#9E6E42' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.16, 0.22, 2.5, 10), [2.65, 1.25, -2.55]), color: '#9E6E42' },
    // Central Charm #10 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, 0.2]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, 0.2]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 1 & 2. Twin polar-UV spinning alpine windmill vanes!
  const vaneGroups = new Map<string, THREE.Group>();
  for (const [id, vx] of [['shrine10:vane_north', -2.65], ['shrine10:vane_south', 2.65]] as const) {
    const vg = new THREE.Group();
    vg.position.set(vx, 1.95, -2.25);
    root.add(vg);
    vaneGroups.set(id, vg);
    const geo = makePolarWashableDisc(new THREE.RingGeometry(0.22, 1.08, 22), 0.22, 1.08, 'xy');
    registerWashable(id, geo, vg, { color: '#F5E5C8', map: textures.butcherBlock, roughness: 0.68 }, 1.25);
  }

  // 3. `shrine10:wind_bell` — Central Copper Highland Wind-Bell!
  const bellGroup = new THREE.Group();
  bellGroup.position.set(0, 1.75, -2.55);
  root.add(bellGroup);
  registerWashable('shrine10:wind_bell', new THREE.PlaneGeometry(1.75, 1.45, 1, 1), bellGroup, {
    color: '#E8A55C',
    map: textures.hammeredCopper,
    metalness: 0.72,
    roughness: 0.26,
  }, 1.35);

  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.94, 0.2);
  root.add(charmGroup);
  charmGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.22, 14, 12), [0, 0, 0], [0, 0, 0], [1.1, 0.92, 1.1]), color: '#FFE066' },
          { geometry: transformGeometry(new THREE.TorusGeometry(0.18, 0.032, 8, 16, Math.PI), [0, 0.18, 0]), color: '#FFF2A8' },
          { geometry: transformGeometry(new THREE.ConeGeometry(0.07, 0.18, 8), [0.22, 0.04, 0], [0, 0, -0.95]), color: '#FFE880' },
        ]),
      ),
      goldMat,
    ),
  );

  const roomBounds = { minX: -4.35, maxX: 4.35, minZ: -1.15, maxZ: 4.55 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.58, maxZ: 0.98 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.2);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #10 (Four Winds)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_four_winds',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Teapot Peak',
      position: new THREE.Vector3(0, 0.8, 4.35),
      radius: 1.9,
      targetId: 'teapot_peak',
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
        cleaned.has('shrine10:vane_north') &&
        cleaned.has('shrine10:vane_south') &&
        cleaned.has('shrine10:wind_bell');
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
      for (const [id, entry] of surfaces) {
        entry.handle.update(dt);
        const clean = entry.handle.getCleanRatio() >= 0.95;
        if (clean) cleanCount += 1;
        const vg = vaneGroups.get(id);
        if (vg && clean) vg.rotation.z -= dt * 2.4 * m;
      }

      if ((surfaces.get('shrine10:wind_bell')?.handle.getCleanRatio() ?? 0) >= 0.95) {
        bellGroup.rotation.z = Math.sin(elapsed * 2.8) * 0.14 * m;
      }

      const unlocked = shrineCompleted || cleanCount === 3;
      const targetCharmY = unlocked ? 1.18 : 1.94;
      charmGroup.position.y += (targetCharmY - charmGroup.position.y) * Math.min(1, dt * 3.5);
      charmGroup.rotation.y += dt * (unlocked ? 1.85 : 0.55) * m;
      if (celebrationTimer > 0) {
        celebrationTimer = Math.max(0, celebrationTimer - dt);
        const s = 1 + Math.sin((1 - celebrationTimer / 2.0) * Math.PI) * 0.35 * m;
        charmGroup.scale.set(s, s, s);
        goldMat.emissiveIntensity = 1.25;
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
