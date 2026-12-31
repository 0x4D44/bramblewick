import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_STEAMED_GLASS_SURFACES } from '../data/greenhouse';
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
  mergeColoredGeometries,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';
import type { ZoneCameraProfile } from './zoneTypes';

export const SHRINE_STEAMED_GLASS_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#E3F3EA',
  fogHex: '#ECF7F0',
  fogDensity: 0.0085,
  baseDist: 5.2,
  defaultPitch: 0.36,
  defaultYaw: 0.0,
  clampMinX: -5.4,
  clampMaxX: 5.4,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 4.8,
};

export const DEFAULT_SHRINE7_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine7:shutter_west': { displayName: 'West Glasshouse Shutter', maskTier: 'medium', grimeType: 'taffy_vine', material: 'ceramic' },
  'shrine7:shutter_east': { displayName: 'East Glasshouse Shutter', maskTier: 'medium', grimeType: 'taffy_vine', material: 'ceramic' },
  'shrine7:prism_pedestal': { displayName: 'Sunbeam Crystal Prism', maskTier: 'medium', grimeType: 'taffy_vine', material: 'ceramic' },
};

export interface ShrineSteamedGlassBuild {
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
 * Builds Stage 3C Shrine #7: Shrine of the Steamed Glass (`shrine_steamed_glass`)!
 * - Melt Taffy-Vines off twin Victorian greenhouse shutters + crystal prism panel with the
 *   Sun-Steam Kettle Wand -> shutters swing open and cast warm sunbeams onto Golden Charm #7!
 */
export function buildShrineSteamedGlassScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineSteamedGlassBuild {
  const root = new THREE.Group();
  root.name = 'ShrineSteamedGlass';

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

  const canonicalMap = new Map(SHRINE_STEAMED_GLASS_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE7_SURFACE_SPECS[surfaceId];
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
      roughness: matOpts.roughness ?? 0.34,
      metalness: matOpts.metalness ?? 0.08,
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
    new THREE.MeshStandardMaterial({ color: '#EFE8D8', map: textures.cobbleStone, vertexColors: true, roughness: 0.8 }),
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

  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(5.8, 6.0, 0.22, 8));
  floorGeo.translate(0, -0.1, 0.6);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const staticParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.BoxGeometry(9.6, 1.85, 0.65), [0, 0.92, -3.75]), color: '#DCE8D8' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.65, 1.65, 7.6), [-4.95, 0.82, 0.1]), color: '#DCE8D8' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.65, 1.65, 7.6), [4.95, 0.82, 0.1]), color: '#DCE8D8' },
    // Low south return threshold stones (zero camera obstruction!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Central Charm #7 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, 0.25]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, 0.25]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 1 & 2. `shrine7:shutter_west` & `shrine7:shutter_east` — Hinged Botanical Glass Shutters!
  const shutterGroups = new Map<string, { group: THREE.Group; openYaw: number }>();
  for (const [id, sx, openYaw] of [
    ['shrine7:shutter_west', -2.55, 0.42],
    ['shrine7:shutter_east', 2.55, -0.42],
  ] as const) {
    const sg = new THREE.Group();
    sg.position.set(sx, 1.45, -2.55);
    root.add(sg);
    shutterGroups.set(id, { group: sg, openYaw });
    registerWashable(id, new THREE.PlaneGeometry(1.85, 1.75, 1, 1), sg, {
      color: '#C6EFE2',
      map: textures.ceramicGlaze,
      roughness: 0.28,
    }, 1.3);
  }

  // 3. `shrine7:prism_pedestal` — Central Crystal Prism Facade!
  {
    const prismGroup = new THREE.Group();
    prismGroup.position.set(0, 1.45, -2.85);
    root.add(prismGroup);
    registerWashable('shrine7:prism_pedestal', new THREE.PlaneGeometry(1.75, 1.85, 1, 1), prismGroup, {
      color: '#D8F5FA',
      map: textures.ceramicGlaze,
      roughness: 0.24,
    }, 1.35);
  }

  // Golden Kettle Charm #7 hovering over pedestal
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.94, 0.25);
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

  const roomBounds = { minX: -4.25, maxX: 4.25, minZ: -1.15, maxZ: 4.55 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.52, maxZ: 1.02 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.25);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #7 (Steamed Glass)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_steamed_glass',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Mossglass Greenhouse',
      position: new THREE.Vector3(0, 0.8, 4.35),
      radius: 1.9,
      targetId: 'mossglass_greenhouse',
    },
  ];

  const spawnPoint = new THREE.Vector3(0, 0, 3.55);
  const spawnYaw = Math.PI;
  let shrineCompleted = false;
  let celebrationTimer = 0;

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
        cleaned.has('shrine7:shutter_west') &&
        cleaned.has('shrine7:shutter_east') &&
        cleaned.has('shrine7:prism_pedestal');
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
      const m = reducedMotion ? 0.3 : 1.0;

      let cleanCount = 0;
      for (const [id, entry] of surfaces) {
        entry.handle.update(dt);
        const clean = entry.handle.getCleanRatio() >= 0.95;
        if (clean) cleanCount += 1;
        const sg = shutterGroups.get(id);
        if (sg) {
          const targetYaw = clean ? sg.openYaw : 0;
          sg.group.rotation.y += (targetYaw - sg.group.rotation.y) * Math.min(1, dt * 4);
        }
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
