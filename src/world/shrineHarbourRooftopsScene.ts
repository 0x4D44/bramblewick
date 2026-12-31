import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_HARBOUR_ROOFTOPS_SURFACES } from '../data/harbour';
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

export const SHRINE_HARBOUR_ROOFTOPS_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#CFEFF9',
  fogHex: '#E2F5FC',
  fogDensity: 0.008,
  baseDist: 5.4,
  defaultPitch: 0.36,
  defaultYaw: 0.0,
  clampMinX: -5.6,
  clampMaxX: 5.6,
  clampMinZ: -2.4,
  clampMaxZ: 8.8,
  clampMaxY: 5.2,
};

export const DEFAULT_SHRINE5_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine5:chime_low': { displayName: 'Low Sea-Breeze Wind-Chime', maskTier: 'medium', grimeType: 'roast_grime', material: 'copper' },
  'shrine5:chime_mid': { displayName: 'Mid Buoy Wind-Chime', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'copper' },
  'shrine5:chime_high': { displayName: 'High Rooftop Wind-Chime', maskTier: 'medium', grimeType: 'roast_grime', material: 'copper' },
};

export interface ShrineHarbourRooftopsBuild {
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
 * Builds Stage 3B Shrine #5: Shrine of the Harbour Rooftops (`shrine_harbour_rooftops`)!
 * - Forgiving, joyful sunlit sea-cove with buoyant cork platforms & 3 tiered hanging
 *   coastal wind-chime sails (`chime_low`, `chime_mid`, `chime_high`) that sway and shimmer
 *   when washed spotless (with Kettle-Jet Hopper glide or boardwalk spray — zero fail-states!).
 */
export function buildShrineHarbourRooftopsScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineHarbourRooftopsBuild {
  const root = new THREE.Group();
  root.name = 'ShrineHarbourRooftops';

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

  const canonicalMap = new Map(SHRINE_HARBOUR_ROOFTOPS_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE5_SURFACE_SPECS[surfaceId];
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
      metalness: matOpts.metalness ?? 0.65,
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

  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#E8CC9F', map: textures.butcherBlock, vertexColors: true, roughness: 0.78 }),
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#45B8CC', map: textures.whitePixel, vertexColors: true, roughness: 0.14, metalness: 0.1 }),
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

  // Sparkling coastal cove water + wide forgiving sunlit boardwalk deck
  const waterGeo = ensureVertexColors(new THREE.PlaneGeometry(16, 14));
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, -0.14, 0);
  root.add(new THREE.Mesh(trackGeo(waterGeo), waterMat));

  const deckGeo = ensureVertexColors(new THREE.BoxGeometry(10.6, 0.22, 9.2));
  deckGeo.translate(0, -0.09, 1.0);
  const deckMesh = new THREE.Mesh(trackGeo(deckGeo), deckMat);
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  const staticParts: ColoredGeoPart[] = [
    // Low south return threshold stones (zero camera obstruction!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Cheerful floating cork rooftop pads & pastel striped awnings
    { geometry: transformGeometry(new THREE.CylinderGeometry(1.15, 1.25, 0.34, 14), [-2.65, 0.17, -1.65]), color: '#D8A26A' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(1.15, 1.25, 0.56, 14), [0.0, 0.28, -2.25]), color: '#E0AC72' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(1.15, 1.25, 0.78, 14), [2.65, 0.39, -1.65]), color: '#D8A26A' },
    // Central Charm #5 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.54, 0.66, 0.72, 12), [0, 0.36, 0.65]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.6, 0.56, 0.1, 12), [0, 0.76, 0.65]), color: '#DFB153' },
  ];

  const chimeSpecList: ReadonlyArray<{ readonly id: string; readonly x: number; readonly y: number; readonly z: number; readonly tint: string }> = [
    { id: 'shrine5:chime_low', x: -2.65, y: 1.55, z: -2.15, tint: '#E89B5E' },
    { id: 'shrine5:chime_mid', x: 0.0, y: 1.85, z: -2.75, tint: '#84D4C6' },
    { id: 'shrine5:chime_high', x: 2.65, y: 2.15, z: -2.15, tint: '#F2C45A' },
  ];
  const chimePivots = new Map<string, { group: THREE.Group; phase: number }>();

  chimeSpecList.forEach((cs, idx) => {
    staticParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.1, cs.y + 0.9, 8), [cs.x - 0.88, (cs.y + 0.9) * 0.5, cs.z]), color: '#9E6E42' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.08, 0.1, cs.y + 0.9, 8), [cs.x + 0.88, (cs.y + 0.9) * 0.5, cs.z]), color: '#9E6E42' },
      { geometry: transformGeometry(new THREE.BoxGeometry(2.05, 0.16, 0.22), [cs.x, cs.y + 0.85, cs.z]), color: '#B58250' },
    );

    const chimeGroup = new THREE.Group();
    chimeGroup.position.set(cs.x, cs.y, cs.z);
    root.add(chimeGroup);

    const sailFace = new THREE.PlaneGeometry(1.52, 1.25, 1, 1);
    registerWashable(cs.id, sailFace, chimeGroup, {
      color: cs.tint,
      map: textures.hammeredCopper,
      metalness: 0.65,
      roughness: 0.3,
    }, 1.2);
    chimePivots.set(cs.id, { group: chimeGroup, phase: idx * 1.3 });
  });

  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // Golden Kettle Charm #5 hovering over pedestal
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.92, 0.65);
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

  const roomBounds = { minX: -4.5, maxX: 4.5, minZ: -1.1, maxZ: 4.65 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.1, maxZ: 1.4 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.65);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #5 (Harbour Rooftops)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_harbour_rooftops',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Pebblecove Harbour',
      position: new THREE.Vector3(0, 0.8, 4.4),
      radius: 1.9,
      targetId: 'pebblecove_harbour',
    },
  ];

  const spawnPoint = new THREE.Vector3(0, 0, 3.6);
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
        cleaned.has('shrine5:chime_low') &&
        cleaned.has('shrine5:chime_mid') &&
        cleaned.has('shrine5:chime_high');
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
        const cp = chimePivots.get(id);
        if (cp) {
          cp.group.rotation.z = clean ? Math.sin(elapsed * 2.8 + cp.phase) * 0.12 * m : 0;
        }
      }

      const unlocked = shrineCompleted || cleanCount === 3;
      const targetCharmY = unlocked ? 1.18 : 1.92;
      charmGroup.position.y += (targetCharmY - charmGroup.position.y) * Math.min(1, dt * 3.5);
      charmGroup.rotation.y += dt * (unlocked ? 1.85 : 0.55) * m;
      if (celebrationTimer > 0) {
        celebrationTimer = Math.max(0, celebrationTimer - dt);
        const s = 1 + Math.sin((1 - celebrationTimer / 2.0) * Math.PI) * 0.35 * m;
        charmGroup.scale.set(s, s, s);
        goldMat.emissiveIntensity = 1.25;
      } else {
        charmGroup.scale.set(1, 1, 1);
        goldMat.emissiveIntensity = unlocked ? 0.8 : 0.35;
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
