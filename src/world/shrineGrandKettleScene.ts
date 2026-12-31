import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_GRAND_KETTLE_SURFACES } from '../data/peak';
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

export const SHRINE_GRAND_KETTLE_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#F7EFE2',
  fogHex: '#FAF3E8',
  fogDensity: 0.008,
  baseDist: 5.4,
  defaultPitch: 0.36,
  defaultYaw: 0.0,
  clampMinX: -5.5,
  clampMaxX: 5.5,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 5.0,
};

export const DEFAULT_SHRINE12_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = Object.fromEntries(
  SHRINE_GRAND_KETTLE_SURFACES.map((def) => [
    def.surfaceId,
    {
      displayName: def.displayName,
      maskTier: def.maskTier,
      grimeType: def.grimeType,
      material: def.material ?? 'copper',
    },
  ]),
);

export interface ShrineGrandKettleBuild {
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
 * Builds Stage 3D Shrine #12: Shrine of the Grand Kettle (`shrine_grand_kettle`)!
 * - Celebratory all-gadget capstone monument: Baked-Crust Spout + Taffy-Vine Handle +
 *   Royal-Crust Grand Copper Kettle Crown awarding Golden Kettle Charm #12 (Gran's Master Shine!)!
 */
export function buildShrineGrandKettleScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineGrandKettleBuild {
  const root = new THREE.Group();
  root.name = 'ShrineGrandKettle';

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
    const base = DEFAULT_SHRINE12_SURFACE_SPECS[surfaceId];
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
      roughness: matOpts.roughness ?? 0.26,
      metalness: matOpts.metalness ?? 0.72,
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
    new THREE.MeshStandardMaterial({ color: '#F3EAE0', map: textures.cobbleStone, vertexColors: true, roughness: 0.8 }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.whitePixel, vertexColors: true, roughness: 0.64 }),
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F7CE54',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#E6A82E',
      emissiveIntensity: 0.55,
      metalness: 0.84,
      roughness: 0.18,
    }),
  );

  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(6.0, 6.2, 0.22, 12));
  floorGeo.translate(0, -0.1, 0.6);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const staticParts: ColoredGeoPart[] = [
    // Low south return threshold stones
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Monument stone dais & central Charm #12 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(2.2, 2.5, 0.34, 16), [0, 0.17, -2.65]), color: '#E8DFCE' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, 0.35]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, 0.35]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 1 & 2. Flanking Grand Kettle Spout (Baked Crust) & Handle (Taffy-Vine) sculpted copper relief panels!
  const spoutGroup = new THREE.Group();
  spoutGroup.position.set(-2.45, 1.48, -2.45);
  root.add(spoutGroup);
  registerWashable('shrine12:kettle_spout', new THREE.PlaneGeometry(1.75, 1.65, 1, 1), spoutGroup, {
    color: '#E69B58',
    map: textures.hammeredCopper,
  });

  const handleGroup = new THREE.Group();
  handleGroup.position.set(2.45, 1.48, -2.45);
  root.add(handleGroup);
  registerWashable('shrine12:kettle_handle', new THREE.PlaneGeometry(1.75, 1.65, 1, 1), handleGroup, {
    color: '#F0B85A',
    map: textures.hammeredCopper,
  });

  // 3. `shrine12:kettle_crown` (hero 128×128, Royal Crust) — Monumental Center Copper Kettle Crown!
  {
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.35, -2.65);
    root.add(crownGroup);

    const staticProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.15, 0.08),
      new THREE.Vector2(1.42, 0.85),
      new THREE.Vector2(1.25, 1.75),
      new THREE.Vector2(0.84, 2.2),
      new THREE.Vector2(0.0, 2.42),
    ];
    // Outward-facing belly & shoulder ONLY (zero unreachable bottom cap or flat overhead finial cap!)
    const washableProfile = [
      new THREE.Vector2(1.15, 0.08),
      new THREE.Vector2(1.42, 0.72),
      new THREE.Vector2(1.38, 1.3),
      new THREE.Vector2(1.22, 1.78),
      new THREE.Vector2(0.84, 2.2),
    ];
    const topCapProfile = [
      new THREE.Vector2(0.84, 2.2),
      new THREE.Vector2(0.45, 2.35),
      new THREE.Vector2(0.0, 2.42),
    ];
    const frontGeo = applyWarmVertexAo(
      new THREE.LatheGeometry(washableProfile, 22, -Math.PI * 0.5, Math.PI),
      0.08,
      2.2,
      0.12,
    );
    registerWashable('shrine12:kettle_crown', frontGeo, crownGroup, {
      color: '#F2BC54',
      map: textures.hammeredCopper,
    }, 1.9);

    crownGroup.add(
      new THREE.Mesh(
        trackGeo(
          mergeColoredGeometries([
            { geometry: new THREE.LatheGeometry(staticProfile, 14, Math.PI * 0.5, Math.PI), color: '#F2BC54' },
            { geometry: new THREE.LatheGeometry(topCapProfile, 16), color: '#F2BC54' },
            { geometry: transformGeometry(new THREE.TorusGeometry(0.92, 0.1, 8, 18, Math.PI), [0, 2.25, 0]), color: '#FFE066' },
          ]),
        ),
        decorMat,
      ),
    );
  }

  // Golden Kettle Charm #12 (Master Crown Charm!) hovering over pedestal
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.96, 0.35);
  root.add(charmGroup);
  charmGroup.add(
    new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.SphereGeometry(0.25, 14, 12), [0, 0, 0], [0, 0, 0], [1.12, 0.94, 1.12]), color: '#FFE46B' },
          { geometry: transformGeometry(new THREE.TorusGeometry(0.21, 0.036, 8, 16, Math.PI), [0, 0.2, 0]), color: '#FFF4B8' },
          { geometry: transformGeometry(new THREE.ConeGeometry(0.075, 0.2, 8), [0.25, 0.04, 0], [0, 0, -0.95]), color: '#FFE880' },
          { geometry: transformGeometry(new THREE.OctahedronGeometry(0.09, 0), [0, 0.32, 0]), color: '#FFFFFF' },
        ]),
      ),
      goldMat,
    ),
  );

  const roomBounds = { minX: -4.35, maxX: 4.35, minZ: -0.95, maxZ: 4.55 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.42, maxZ: 1.12 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.35);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: "Golden Kettle Charm #12 (Gran's Master Shine!)",
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_grand_kettle',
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
        cleaned.has('shrine12:kettle_spout') &&
        cleaned.has('shrine12:kettle_handle') &&
        cleaned.has('shrine12:kettle_crown');
      shrineCompleted = Boolean(state?.completed || allClean);
    },
    triggerCharmCelebration(): void {
      shrineCompleted = true;
      celebrationTimer = 2.2;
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
      const targetCharmY = unlocked ? 1.18 : 1.96;
      charmGroup.position.y += (targetCharmY - charmGroup.position.y) * Math.min(1, dt * 3.5);
      charmGroup.rotation.y += dt * (unlocked ? 2.1 : 0.6) * m;
      if (celebrationTimer > 0) {
        celebrationTimer = Math.max(0, celebrationTimer - dt);
        const s = 1 + Math.sin((1 - celebrationTimer / 2.2) * Math.PI) * 0.4 * m;
        charmGroup.scale.set(s, s, s);
        goldMat.emissiveIntensity = 1.4;
      } else {
        charmGroup.scale.set(1, 1, 1);
        goldMat.emissiveIntensity = unlocked ? 1.0 : 0.4;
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
