import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_CRACKED_SHELL_SURFACES } from '../data/harbour';
import type { KitchenTextureLibrary } from '../render/textures';
import { createWashableSurface } from '../render/washableMaterial';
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
  mergeColoredGeometries,
  mergeWashableParts,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';
import type { ZoneCameraProfile } from './zoneTypes';

export const SHRINE_CRACKED_SHELL_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#D8F1F8',
  fogHex: '#E6F6FA',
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

export const DEFAULT_SHRINE4_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine4:weight_west': { displayName: 'West Pier Counterweight', maskTier: 'medium', grimeType: 'baked_crust', material: 'stone' },
  'shrine4:weight_east': { displayName: 'East Pier Counterweight', maskTier: 'medium', grimeType: 'baked_crust', material: 'stone' },
  'shrine4:drawbridge_latch': { displayName: 'Brass Drawbridge Latch', maskTier: 'medium', grimeType: 'baked_crust', material: 'copper' },
};

export interface ShrineCrackedShellBuild {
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
 * Builds Stage 3B Shrine #4: Shrine of the Cracked Shell (`shrine_cracked_shell`)!
 * - Crack Baked Crust off twin pier counterweights + central copper drawbridge latch
 *   with the Pressure Lance -> counterweights drop smoothly and timber drawbridge lowers!
 */
export function buildShrineCrackedShellScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineCrackedShellBuild {
  const root = new THREE.Group();
  root.name = 'ShrineCrackedShell';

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

  const canonicalMap = new Map(SHRINE_CRACKED_SHELL_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE4_SURFACE_SPECS[surfaceId];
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
      roughness: matOpts.roughness ?? 0.68,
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
    new THREE.MeshStandardMaterial({ color: '#EFE5D2', map: textures.cobbleStone, vertexColors: true, roughness: 0.82 }),
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#47B8CC', map: textures.whitePixel, vertexColors: true, roughness: 0.14, metalness: 0.1 }),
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

  // Sparkling tidepool channel + sunlit limestone south deck
  const waterGeo = ensureVertexColors(new THREE.PlaneGeometry(13.0, 8.8));
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, -0.04, -1.6);
  root.add(new THREE.Mesh(trackGeo(waterGeo), waterMat));

  const deckGeo = ensureVertexColors(new THREE.BoxGeometry(10.4, 0.22, 5.8));
  deckGeo.translate(0, -0.09, 2.55);
  const deckMesh = new THREE.Mesh(trackGeo(deckGeo), floorMat);
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  const staticParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.BoxGeometry(10.6, 1.5, 0.7), [0, 0.75, -4.35]), color: '#DFD2BC' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.7, 1.5, 9.6), [-5.3, 0.75, 0.4]), color: '#DFD2BC' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.7, 1.5, 9.6), [5.3, 0.75, 0.4]), color: '#DFD2BC' },
    // Low south return threshold stones (zero camera obstruction!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 4.95]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 4.95]), color: '#D7C3A1' },
    // Twin timber gantry cranes supporting the counterweights
    { geometry: transformGeometry(new THREE.BoxGeometry(0.24, 2.95, 0.24), [-2.55, 1.48, -2.55]), color: '#8F623C' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.24, 2.95, 0.24), [2.55, 1.48, -2.55]), color: '#8F623C' },
    { geometry: transformGeometry(new THREE.BoxGeometry(5.6, 0.22, 0.28), [0, 2.92, -2.55]), color: '#A77442' },
    // Central Charm #4 pedestal
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.54, 0.66, 0.72, 12), [0, 0.36, 0.35]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.6, 0.56, 0.1, 12), [0, 0.76, 0.35]), color: '#DFB153' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // Animated timber drawbridge that swings smoothly down over the tidepool when counterweights & latch are clean!
  const drawbridgePivot = new THREE.Group();
  drawbridgePivot.position.set(0, 0.08, -0.35);
  root.add(drawbridgePivot);
  drawbridgePivot.add(
    new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.BoxGeometry(2.2, 0.14, 1.85), [0, 0.07, -0.92]), color: '#B58250' },
          { geometry: transformGeometry(new THREE.BoxGeometry(2.28, 0.16, 0.14), [0, 0.08, -1.78]), color: '#8C5F3B' },
        ]),
      ),
      decorMat,
    ),
  );

  // 1 & 2. `shrine4:weight_west` & `shrine4:weight_east` — Suspended Baked-Crust Pier Counterweights!
  const weightGroups = new Map<string, THREE.Group>();
  for (const [id, wx] of [['shrine4:weight_west', -2.55], ['shrine4:weight_east', 2.55]] as const) {
    const wg = new THREE.Group();
    wg.position.set(wx, 1.05, -2.35);
    root.add(wg);
    weightGroups.set(id, wg);
    const parts = buildVisibleBoxParts({
      width: 1.25,
      height: 1.25,
      depth: 0.75,
      offsetY: 0,
      faces: { pz: true, py: true, px: false, nx: false, nz: false, ny: false },
      uvScale: 1.0,
    });
    registerWashable(id, mergeWashableParts(parts), wg, {
      color: '#E7DCC8',
      map: textures.cobbleStone,
      roughness: 0.82,
    }, 1.15);
  }

  // 3. `shrine4:drawbridge_latch` — Central Copper Drawbridge Latch Plate!
  {
    const latchGroup = new THREE.Group();
    latchGroup.position.set(0, 1.55, -2.42);
    root.add(latchGroup);
    const face = new THREE.PlaneGeometry(1.85, 1.15, 1, 1);
    registerWashable('shrine4:drawbridge_latch', face, latchGroup, {
      color: '#E39A5C',
      map: textures.hammeredCopper,
      metalness: 0.7,
      roughness: 0.28,
    }, 1.25);
  }

  // Golden Kettle Charm #4 hovering over the central pedestal!
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.92, 0.35);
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

  const roomBounds = { minX: -4.45, maxX: 4.45, minZ: -0.15, maxZ: 4.6 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.42, maxZ: 1.12 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.35);
  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #4 (Cracked Shell)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_cracked_shell',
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
        cleaned.has('shrine4:weight_west') &&
        cleaned.has('shrine4:weight_east') &&
        cleaned.has('shrine4:drawbridge_latch');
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
        const wg = weightGroups.get(id);
        if (wg) {
          const targetY = clean ? 0.58 : 1.25;
          wg.position.y += (targetY - wg.position.y) * Math.min(1, dt * 4);
        }
      }

      const unlocked = shrineCompleted || cleanCount === 3;
      const targetBridgeRot = unlocked ? 0 : -0.95;
      drawbridgePivot.rotation.x += (targetBridgeRot - drawbridgePivot.rotation.x) * Math.min(1, dt * 3.5);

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
