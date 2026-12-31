import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_THREE_KETTLES_SURFACES } from '../data/orchard';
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
  mergeWashableParts,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';
import type { ZoneCameraProfile } from './zoneTypes';

export const SHRINE_THREE_KETTLES_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#F3ECE0',
  fogHex: '#F5EFE4',
  fogDensity: 0.009,
  baseDist: 5.2,
  defaultPitch: 0.36,
  defaultYaw: 0.0,
  clampMinX: -5.4,
  clampMaxX: 5.4,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 4.8,
};

export const DEFAULT_SHRINE3_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine3:kettle_low': { displayName: 'Grand Bass Tipping-Kettle', maskTier: 'medium', grimeType: 'roast_grime', material: 'copper' },
  'shrine3:kettle_mid': { displayName: 'Glazed Alto Tipping-Kettle', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'copper' },
  'shrine3:kettle_high': { displayName: 'Soprano Brass Tipping-Kettle', maskTier: 'medium', grimeType: 'roast_grime', material: 'copper' },
};

export interface ShrineThreeKettlesBuild {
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
 * Builds Stage 3A Shrine #3: Shrine of the Three Kettles (`shrine_three_kettles`)!
 * - Sunlit warm-stone orchard vault with 3 melodic sculpted Copper Tipping-Kettles
 *   (Grand Bass left, Glazed Alto center, Soprano right) mounted over ceramic basins!
 * - Each kettle nods gently with golden harmonic rings once washed spotless, lowering
 *   Golden Kettle Charm #3 onto the central pedestal (unlocking 3-Charm Copper Polish!).
 * - Zero stressful timers, low south return stone threshold markers (zero camera blocking!),
 *   unified OpaquePBR + WashableSurfaceMaterial (0 new WebGL shader programs!).
 */
export function buildShrineThreeKettlesScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineThreeKettlesBuild {
  const root = new THREE.Group();
  root.name = 'ShrineThreeKettles';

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

  const canonicalMap = new Map(SHRINE_THREE_KETTLES_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE3_SURFACE_SPECS[surfaceId];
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

  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F2E7D4',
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

  // Sunlit octagonal orchard vault floor
  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(5.8, 6.0, 0.22, 8));
  floorGeo.translate(0, -0.1, 0.6);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Vault stone arc walls, 3 ceramic catch basins, central pedestal & low south return threshold stones
  const staticParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.BoxGeometry(9.6, 1.85, 0.65), [0, 0.92, -3.75]), color: '#E2D5BE' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.65, 1.65, 7.6), [-4.95, 0.82, 0.1]), color: '#E2D5BE' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.65, 1.65, 7.6), [4.95, 0.82, 0.1]), color: '#E2D5BE' },
    // Low sunlit south return stone threshold markers (never blocks camera orbit!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Central Charm #3 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, 0.1]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, 0.1]), color: '#DFB153' },
  ];

  // Build the 3 Melodic Copper Tipping-Kettles (Grand Bass left, Alto center, Soprano right!)
  const kettleSpecs: ReadonlyArray<{
    readonly id: string;
    readonly x: number;
    readonly z: number;
    readonly scale: number;
    readonly tint: string;
  }> = [
    { id: 'shrine3:kettle_low', x: -2.65, z: -2.15, scale: 1.18, tint: '#DE8752' },
    { id: 'shrine3:kettle_mid', x: 0.0, z: -2.45, scale: 1.0, tint: '#E69B5A' },
    { id: 'shrine3:kettle_high', x: 2.65, z: -2.15, scale: 0.86, tint: '#F0B85A' },
  ];

  const kettlePivotMap = new Map<string, { pivot: THREE.Group; ring: THREE.Mesh; phase: number }>();

  kettleSpecs.forEach((ks, idx) => {
    // Timber pivot yoke + ceramic turquoise catch basin beneath each kettle
    staticParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.75, 0.62, 0.34, 14), [ks.x, 0.17, ks.z]), color: '#F3EAD8' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 14), [ks.x, 0.32, ks.z]), color: '#58BECF' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.14, 1.55, 0.14), [ks.x - 0.82 * ks.scale, 0.92, ks.z]), color: '#9C6B42' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.14, 1.55, 0.14), [ks.x + 0.82 * ks.scale, 0.92, ks.z]), color: '#9C6B42' },
    );

    const kettleGroup = new THREE.Group();
    kettleGroup.position.set(ks.x, 1.38, ks.z);
    root.add(kettleGroup);

    // 180-deg room-facing (+Z) sculpted copper kettle body (zero unreachable bottom/top caps!)
    const staticProfile = [
      new THREE.Vector2(0.0, -0.42 * ks.scale),
      new THREE.Vector2(0.46 * ks.scale, -0.34 * ks.scale),
      new THREE.Vector2(0.58 * ks.scale, -0.05 * ks.scale),
      new THREE.Vector2(0.52 * ks.scale, 0.24 * ks.scale),
      new THREE.Vector2(0.36 * ks.scale, 0.44 * ks.scale),
      new THREE.Vector2(0.0, 0.5 * ks.scale),
    ];
    const washableProfile = [
      new THREE.Vector2(0.46 * ks.scale, -0.34 * ks.scale),
      new THREE.Vector2(0.58 * ks.scale, -0.05 * ks.scale),
      new THREE.Vector2(0.52 * ks.scale, 0.24 * ks.scale),
      new THREE.Vector2(0.36 * ks.scale, 0.44 * ks.scale),
    ];
    const topCapProfile = [
      new THREE.Vector2(0.36 * ks.scale, 0.44 * ks.scale),
      new THREE.Vector2(0.0, 0.5 * ks.scale),
    ];
    const bottomCapProfile = [
      new THREE.Vector2(0.0, -0.42 * ks.scale),
      new THREE.Vector2(0.46 * ks.scale, -0.34 * ks.scale),
    ];
    // Phi [-PI/2 .. +PI/2] faces strictly +Z (toward the vault center & camera!)
    const frontBody = applyWarmVertexAo(
      new THREE.LatheGeometry(washableProfile, 18, -Math.PI * 0.5, Math.PI),
      -0.34 * ks.scale,
      0.44 * ks.scale,
      0.12,
    );
    registerWashable(
      ks.id,
      mergeWashableParts([{ geometry: frontBody, areaWeight: 2.0 }]),
      kettleGroup,
      {
        color: ks.tint,
        map: textures.hammeredCopper,
        metalness: 0.72,
        roughness: 0.28,
      },
      1.15,
    );

    // Matching clean back shell, caps, arching brass handle & side spout (zero occlusion on washable front!)
    const trimMesh = new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: new THREE.LatheGeometry(staticProfile, 12, Math.PI * 0.5, Math.PI), color: ks.tint },
          { geometry: new THREE.LatheGeometry(topCapProfile, 14), color: ks.tint },
          { geometry: new THREE.LatheGeometry(bottomCapProfile, 14), color: ks.tint },
          { geometry: transformGeometry(new THREE.TorusGeometry(0.42 * ks.scale, 0.045 * ks.scale, 8, 16, Math.PI), [0, 0.44 * ks.scale, 0]), color: '#E8BE5E' },
          { geometry: transformGeometry(new THREE.CylinderGeometry(0.08 * ks.scale, 0.12 * ks.scale, 0.38 * ks.scale, 10), [0.56 * ks.scale, 0.08 * ks.scale, 0], [0, 0, -1.15]), color: '#E8BE5E' },
        ]),
      ),
      decorMat,
    );
    kettleGroup.add(trimMesh);

    // Glowing golden harmonic halo ring around basin when kettle is clean!
    const ring = new THREE.Mesh(
      trackGeo(ensureVertexColors(new THREE.TorusGeometry(0.72, 0.045, 8, 20), '#FFE27A')),
      goldMat,
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(ks.x, 0.38, ks.z);
    ring.visible = false;
    root.add(ring);

    kettlePivotMap.set(ks.id, { pivot: kettleGroup, ring, phase: idx * 1.4 });
  });

  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // Golden Kettle Charm #3 hovering over the sunlit central pedestal!
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.92, 0.1);
  root.add(charmGroup);
  const charmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.SphereGeometry(0.23, 14, 12), [0, 0, 0], [0, 0, 0], [1.1, 0.92, 1.1]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.19, 0.032, 8, 16, Math.PI), [0, 0.18, 0]), color: '#FFF2A8' },
        { geometry: transformGeometry(new THREE.ConeGeometry(0.072, 0.18, 8), [0.23, 0.04, 0], [0, 0, -0.95]), color: '#FFE880' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.058, 10, 8), [0, 0.24, 0]), color: '#FFF4B8' },
      ]),
    ),
    goldMat,
  );
  charmGroup.add(charmMesh);

  const roomBounds = { minX: -4.25, maxX: 4.25, minZ: -1.35, maxZ: 4.55 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.68, maxZ: 0.88 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.1);

  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #3 (Three Kettles)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_three_kettles',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Sunmallow Orchard',
      position: new THREE.Vector3(0, 0.8, 4.35),
      radius: 1.9,
      targetId: 'sunmallow_orchard',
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
    syncShrineState(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void {
      const cleaned = new Set(cleanedSurfaceIds);
      const allClean =
        cleaned.has('shrine3:kettle_low') &&
        cleaned.has('shrine3:kettle_mid') &&
        cleaned.has('shrine3:kettle_high');
      shrineCompleted = Boolean(state?.completed || allClean);
    },
    triggerCharmCelebration(): void {
      shrineCompleted = true;
      celebrationTimer = 2.0;
    },
    triggerSurfaceBounce(surfaceId: string): void {
      const entry = surfaces.get(surfaceId);
      if (entry) entry.bounceTimer = 0.65;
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
    update(dtSec: number, reducedMotion: boolean): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      let cleanCount = 0;
      for (const [id, entry] of surfaces) {
        entry.handle.update(dt);
        const clean = entry.handle.getCleanRatio() >= 0.95;
        if (clean) cleanCount += 1;

        const kp = kettlePivotMap.get(id);
        if (kp) {
          kp.ring.visible = clean;
          // Rhythmic harmonic tipping nod once washed spotless!
          kp.pivot.rotation.x = clean ? (0.16 + Math.sin(elapsed * 2.3 + kp.phase) * 0.14) * m : 0;
        }
        if (entry.bounceTimer > 0) {
          entry.bounceTimer = Math.max(0, entry.bounceTimer - dt);
          const p = 1 - entry.bounceTimer / 0.65;
          entry.propGroup.position.y = entry.baseY + Math.max(0, Math.sin(p * Math.PI * 2) * (1 - p) * 0.08 * m);
          if (entry.bounceTimer <= 0) entry.propGroup.position.y = entry.baseY;
        }
      }

      const unlocked = shrineCompleted || cleanCount === 3;
      const targetCharmY = unlocked ? 1.18 : 1.92;
      charmGroup.position.y += (targetCharmY - charmGroup.position.y) * Math.min(1, dt * 3.5);
      charmGroup.position.y += Math.sin(elapsed * 3.0) * 0.004 * m;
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
