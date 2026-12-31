import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_LANTERN_GROVE_SURFACES } from '../data/greenhouse';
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

export const SHRINE_LANTERN_GROVE_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#E8EFE2',
  fogHex: '#F0F4EB',
  fogDensity: 0.0085,
  baseDist: 5.3,
  defaultPitch: 0.38,
  defaultYaw: 0.0,
  clampMinX: -5.4,
  clampMaxX: 5.4,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 4.9,
};

export const DEFAULT_SHRINE9_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine9:geyser_north': { displayName: 'North Mineral Geyser', maskTier: 'medium', grimeType: 'taffy_vine', material: 'stone' },
  'shrine9:geyser_south': { displayName: 'South Mineral Geyser', maskTier: 'medium', grimeType: 'taffy_vine', material: 'stone' },
  'shrine9:lantern_arch': { displayName: 'Copper Lantern Fern-Arch', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'copper' },
};

export interface ShrineLanternGroveBuild {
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
 * Builds Stage 3C Shrine #9: Shrine of the Lantern Grove (`shrine_lantern_grove`)!
 * - Calm twin Taffy-Vined Gravy-Geysers into glowing turquoise mineral springs & wash
 *   the Copper Lantern Fern-Arch spotless -> lanterns glow golden and Charm #9 descends
 *   (unlocking the 9-Charm Gentle Glow backpack perk!).
 */
export function buildShrineLanternGroveScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineLanternGroveBuild {
  const root = new THREE.Group();
  root.name = 'ShrineLanternGrove';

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

  const canonicalMap = new Map(SHRINE_LANTERN_GROVE_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE9_SURFACE_SPECS[surfaceId];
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
    celebrationRadius = 1.1,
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
      roughness: matOpts.roughness ?? 0.72,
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
    new THREE.MeshStandardMaterial({ color: '#DDE8D4', map: textures.meadowGrass, vertexColors: true, roughness: 0.88 }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({ map: textures.whitePixel, vertexColors: true, roughness: 0.66 }),
  );
  const springMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#62E2D6',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#38BEB2',
      emissiveIntensity: 0.4,
      roughness: 0.14,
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

  const floorGeo = ensureVertexColors(new THREE.CylinderGeometry(5.9, 6.1, 0.22, 12));
  floorGeo.translate(0, -0.1, 0.6);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), floorMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const staticParts: ColoredGeoPart[] = [
    // Low south return threshold stones (zero camera obstruction!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Fern arch timber posts framing `shrine9:lantern_arch`
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.14, 0.16, 2.65, 10), [-1.45, 1.32, -2.65]), color: '#8C5E3A' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.14, 0.16, 2.65, 10), [1.45, 1.32, -2.65]), color: '#8C5E3A' },
    { geometry: transformGeometry(new THREE.BoxGeometry(3.35, 0.22, 0.34), [0, 2.62, -2.65]), color: '#A77442' },
    // Central Charm #9 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.74, 12), [0, 0.37, 0.15]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.78, 0.15]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 1 & 2. `shrine9:geyser_north` & `shrine9:geyser_south` — Twin Polar-UV Mineral Geysers!
  const geyserWaterMap = new Map<string, THREE.Mesh>();
  for (const [id, gx, gz] of [
    ['shrine9:geyser_north', -2.45, -1.05],
    ['shrine9:geyser_south', 2.45, -1.05],
  ] as const) {
    const gg = new THREE.Group();
    gg.position.set(gx, 0, gz);
    root.add(gg);

    const rimGeo = makePolarWashableDisc(
      new THREE.RingGeometry(0.75, 1.38, 22).rotateX(-Math.PI / 2),
      0.75,
      1.38,
      'xz',
    );
    rimGeo.translate(0, 0.06, 0);
    registerWashable(id, rimGeo, gg, { color: '#EFE5D2', map: textures.cobbleStone, roughness: 0.8 }, 1.2);

    const water = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.CircleGeometry(0.78, 18))), springMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(gx, 0.05, gz);
    water.visible = false;
    root.add(water);
    geyserWaterMap.set(id, water);
  }

  // 3. `shrine9:lantern_arch` — Ornate Copper Lantern Arch Plate + Hanging Glow Lanterns!
  {
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 1.62, -2.58);
    root.add(archGroup);
    registerWashable('shrine9:lantern_arch', new THREE.PlaneGeometry(2.35, 1.38, 1, 1), archGroup, {
      color: '#E69B5A',
      map: textures.hammeredCopper,
      metalness: 0.7,
      roughness: 0.28,
    }, 1.4);
  }

  const lanternOrbs = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 10, 8), [-0.95, 2.28, -2.35]), color: '#FFE588' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.22, 10, 8), [0.0, 2.38, -2.35]), color: '#FFF0A8' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 10, 8), [0.95, 2.28, -2.35]), color: '#FFE588' },
      ]),
    ),
    goldMat,
  );
  lanternOrbs.visible = false;
  root.add(lanternOrbs);

  // Golden Kettle Charm #9 hovering over pedestal
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.94, 0.15);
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

  const roomBounds = { minX: -4.35, maxX: 4.35, minZ: -1.45, maxZ: 4.55 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.62, maxZ: 0.92 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.15);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #9 (Lantern Grove)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_lantern_grove',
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
        cleaned.has('shrine9:geyser_north') &&
        cleaned.has('shrine9:geyser_south') &&
        cleaned.has('shrine9:lantern_arch');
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
        const w = geyserWaterMap.get(id);
        if (w) w.visible = clean;
      }

      lanternOrbs.visible = (surfaces.get('shrine9:lantern_arch')?.handle.getCleanRatio() ?? 0) >= 0.95;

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
        goldMat.emissiveIntensity = unlocked ? 0.9 : 0.35;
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
