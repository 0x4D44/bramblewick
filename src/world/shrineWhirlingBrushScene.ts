import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_WHIRLING_BRUSH_SURFACES } from '../data/greenhouse';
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

export const SHRINE_WHIRLING_BRUSH_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#E6F2E4',
  fogHex: '#EFF6ED',
  fogDensity: 0.0085,
  baseDist: 5.5,
  defaultPitch: 0.46,
  defaultYaw: 0.0,
  clampMinX: -5.6,
  clampMaxX: 5.6,
  clampMinZ: -2.4,
  clampMaxZ: 8.8,
  clampMaxY: 5.4,
};

export const DEFAULT_SHRINE8_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine8:mosaic_outer': { displayName: 'Outer Botanical Mosaic Ring', maskTier: 'medium', grimeType: 'roast_grime', material: 'stone' },
  'shrine8:mosaic_middle': { displayName: 'Middle Honey-Tile Mosaic Ring', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'stone' },
  'shrine8:mosaic_center': { displayName: 'Central Ceramic Sun-Mosaic', maskTier: 'medium', grimeType: 'roast_grime', material: 'ceramic' },
};

export interface ShrineWhirlingBrushBuild {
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
 * Builds Stage 3C Shrine #8: Shrine of the Whirling Brush (`shrine_whirling_brush`)!
 * - Sunlit circular mosaic courtyard with 3 concentric polar-UV floor mosaic rings
 *   (100% reachability!) designed for joyful sweeping with the Whisk Spinner!
 */
export function buildShrineWhirlingBrushScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineWhirlingBrushBuild {
  const root = new THREE.Group();
  root.name = 'ShrineWhirlingBrush';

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

  const canonicalMap = new Map(SHRINE_WHIRLING_BRUSH_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE8_SURFACE_SPECS[surfaceId];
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
    matOpts: { color?: THREE.ColorRepresentation; map?: THREE.Texture | null; roughness?: number },
    celebrationRadius = 1.4,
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
      metalness: 0.04,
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
    new THREE.MeshStandardMaterial({ color: '#EDE4D2', map: textures.cobbleStone, vertexColors: true, roughness: 0.84 }),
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

  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(6.1, 6.3, 0.22, 16));
  floorGeo.translate(0, -0.1, 0.4);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const staticParts: ColoredGeoPart[] = [
    // Low south return threshold stones (zero camera obstruction!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // North Charm #8 pedestal overlooking the concentric mosaic courtyard
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, -3.55]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, -3.55]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 3 Concentric Polar-UV Mosaic Rings centered at (0, 0.04, 0.25) -> 100% reachability!
  const ringSpecs: ReadonlyArray<{ readonly id: string; readonly rIn: number; readonly rOut: number; readonly color: string; readonly tex: THREE.Texture }> = [
    { id: 'shrine8:mosaic_outer', rIn: 2.35, rOut: 3.35, color: '#9BD6B8', tex: textures.cobbleStone },
    { id: 'shrine8:mosaic_middle', rIn: 1.35, rOut: 2.28, color: '#F5DA92', tex: textures.cobbleStone },
    { id: 'shrine8:mosaic_center', rIn: 0.25, rOut: 1.28, color: '#A8E3E8', tex: textures.ceramicGlaze },
  ];
  for (const rs of ringSpecs) {
    const g = new THREE.Group();
    g.position.set(0, 0, 0.25);
    root.add(g);
    const geo = makePolarWashableDisc(
      new THREE.RingGeometry(rs.rIn, rs.rOut, 28).rotateX(-Math.PI / 2),
      rs.rIn,
      rs.rOut,
      'xz',
    );
    geo.translate(0, 0.045, 0);
    registerWashable(rs.id, geo, g, { color: rs.color, map: rs.tex, roughness: 0.56 }, rs.rOut);
  }

  // Golden Kettle Charm #8 hovering over north pedestal
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.94, -3.55);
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

  const roomBounds = { minX: -4.45, maxX: 4.45, minZ: -2.85, maxZ: 4.6 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -4.3, maxZ: -2.8 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, -3.55);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #8 (Whirling Brush)',
      position: charmPosition.clone(),
      radius: 2.1,
      targetId: 'shrine_whirling_brush',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Mossglass Greenhouse',
      position: new THREE.Vector3(0, 0.8, 4.4),
      radius: 1.9,
      targetId: 'mossglass_greenhouse',
    },
  ];

  const spawnPoint = new THREE.Vector3(0, 0, 3.85);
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
        cleaned.has('shrine8:mosaic_outer') &&
        cleaned.has('shrine8:mosaic_middle') &&
        cleaned.has('shrine8:mosaic_center');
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
      for (const entry of surfaces.values()) {
        entry.handle.update(dt);
        if (entry.handle.getCleanRatio() >= 0.95) cleanCount += 1;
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
