import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_FOAM_BRIDGE_SURFACES } from '../data/orchard';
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
  type WashableSubPart,
} from './washableGeometry';
import type { ZoneCameraProfile } from './zoneTypes';

export const SHRINE_FOAM_BRIDGE_CAMERA_PROFILE: ZoneCameraProfile = {
  bgHex: '#E0F4F7',
  fogHex: '#EAF7F8',
  fogDensity: 0.009,
  baseDist: 5.2,
  defaultPitch: 0.38,
  defaultYaw: 0.0,
  clampMinX: -5.4,
  clampMaxX: 5.4,
  clampMinZ: -2.4,
  clampMaxZ: 8.6,
  clampMaxY: 4.8,
};

export const DEFAULT_SHRINE2_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine2:buoy_west': { displayName: 'West Cork Foam Buoy', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'shrine2:buoy_east': { displayName: 'East Cork Foam Buoy', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'shrine2:foam_chimes': { displayName: 'Hanging Brass Foam Chimes', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'copper' },
};

export interface ShrineFoamBridgeBuild {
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
 * Builds Stage 3A Shrine #2: Shrine of the Foam Bridge (`shrine_foam_bridge`)!
 * - Sunlit turquoise cove with 2 floating Sticky-Glaze Cork Buoys that rise flush
 *   when soaked spotless + Hanging Brass Foam Chimes that gently sway & glow!
 * - Zero stressful timers; low south return stone threshold markers (zero camera blocking!)
 * - Shares unified OpaquePBR + WashableSurfaceMaterial (0 new shader programs!).
 */
export function buildShrineFoamBridgeScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineFoamBridgeBuild {
  const root = new THREE.Group();
  root.name = 'ShrineFoamBridge';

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

  const canonicalMap = new Map(SHRINE_FOAM_BRIDGE_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE2_SURFACE_SPECS[surfaceId];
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
      roughness: matOpts.roughness ?? 0.65,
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
    new THREE.MeshStandardMaterial({
      color: '#EFE5D3',
      map: textures.cobbleStone,
      vertexColors: true,
      roughness: 0.82,
    }),
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#50BACB',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.1,
    }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.68,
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

  // Sparkling cove water basin & sunlit stepped limestone south deck
  const waterGeo = ensureVertexColors(new THREE.PlaneGeometry(13.0, 9.0));
  waterGeo.rotateX(-Math.PI / 2);
  waterGeo.translate(0, -0.02, -1.8);
  root.add(new THREE.Mesh(trackGeo(waterGeo), waterMat));

  const deckGeo = ensureVertexColors(new THREE.BoxGeometry(10.4, 0.2, 6.2));
  deckGeo.translate(0, -0.09, 2.5);
  const deckMesh = new THREE.Mesh(trackGeo(deckGeo), floorMat);
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  // Static cove walls, low south return stone threshold markers (zero tall beam!), and central Charm pedestal
  const staticParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.BoxGeometry(10.8, 1.5, 0.7), [0, 0.75, -4.35]), color: '#DFD2BC' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.7, 1.5, 9.8), [-5.4, 0.75, 0.4]), color: '#DFD2BC' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.7, 1.5, 9.8), [5.4, 0.75, 0.4]), color: '#DFD2BC' },
    // Low sunlit south threshold stones (never blocks camera orbit!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [-1.25, 0.3, 5.05]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.6, 0.42), [1.25, 0.3, 5.05]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 5.05]), color: '#D7C3A1' },
    // Central Charm #2 stone pedestal on the sunlit deck
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.54, 0.66, 0.72, 12), [0, 0.36, 0.15]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.6, 0.56, 0.1, 12), [0, 0.76, 0.15]), color: '#DFB153' },
    // Timber chime arch pillars flanking `shrine2:foam_chimes`
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.12, 0.14, 2.5, 10), [-1.35, 1.25, -2.55]), color: '#9E6E42' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.12, 0.14, 2.5, 10), [1.35, 1.25, -2.55]), color: '#9E6E42' },
    { geometry: transformGeometry(new THREE.BoxGeometry(3.15, 0.22, 0.32), [0, 2.48, -2.55]), color: '#B58250' },
  ];
  const staticMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(staticParts)), decorMat);
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  root.add(staticMesh);

  // 1 & 2. `shrine2:buoy_west` & `shrine2:buoy_east` — Floating Cork Foam Buoys (100% reachable!)
  const buoyGroups = new Map<string, THREE.Group>();
  for (const [id, bx] of [['shrine2:buoy_west', -2.15], ['shrine2:buoy_east', 2.15]] as const) {
    const buoyGroup = new THREE.Group();
    buoyGroup.position.set(bx, 0.05, -1.45);
    root.add(buoyGroup);
    buoyGroups.set(id, buoyGroup);

    const buoyParts: WashableSubPart[] = buildVisibleBoxParts({
      width: 1.9,
      height: 0.34,
      depth: 1.45,
      offsetY: 0.17,
      faces: { py: true, pz: true, px: false, nx: false, nz: false, ny: false },
      uvScale: 0.9,
    });
    registerWashable(id, mergeWashableParts(buoyParts), buoyGroup, {
      color: '#E5BD84',
      map: textures.butcherBlock,
      roughness: 0.72,
    }, 1.2);
  }

  // 3. `shrine2:foam_chimes` — Hanging Brass Foam Chime Sounding Plate + Swaying Bells!
  const chimeGroup = new THREE.Group();
  chimeGroup.position.set(0, 0, -2.55);
  root.add(chimeGroup);
  {
    const chimeParts = buildVisibleBoxParts({
      width: 2.15,
      height: 1.22,
      depth: 0.18,
      offsetY: 1.55,
      faces: { pz: true, px: false, nx: false, nz: false, py: false, ny: false },
      uvScale: 1.0,
    });
    registerWashable('shrine2:foam_chimes', mergeWashableParts(chimeParts), chimeGroup, {
      color: '#E39A5C',
      map: textures.hammeredCopper,
      metalness: 0.68,
      roughness: 0.28,
    }, 1.35);
  }

  // Decorative swinging brass chime tubes hanging along the top rail
  const chimeTubesGroup = new THREE.Group();
  chimeTubesGroup.position.set(0, 2.38, -2.38);
  root.add(chimeTubesGroup);
  const chimeTubesMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.78, 10), [-0.72, -0.45, 0]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.64, 10), [-0.24, -0.38, 0]), color: '#F5C44C' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.56, 10), [0.24, -0.34, 0]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.055, 0.055, 0.48, 10), [0.72, -0.3, 0]), color: '#F5C44C' },
      ]),
    ),
    goldMat,
  );
  chimeTubesGroup.add(chimeTubesMesh);

  // Golden Kettle Charm #2 hovering over the pedestal!
  const charmGroup = new THREE.Group();
  charmGroup.position.set(0, 1.9, 0.15);
  root.add(charmGroup);
  const charmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.SphereGeometry(0.22, 14, 12), [0, 0, 0], [0, 0, 0], [1.1, 0.92, 1.1]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.18, 0.032, 8, 16, Math.PI), [0, 0.18, 0]), color: '#FFF2A8' },
        { geometry: transformGeometry(new THREE.ConeGeometry(0.07, 0.18, 8), [0.22, 0.04, 0], [0, 0, -0.95]), color: '#FFE880' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.055, 10, 8), [0, 0.23, 0]), color: '#FFF4B8' },
      ]),
    ),
    goldMat,
  );
  charmGroup.add(charmMesh);

  const roomBounds = { minX: -4.45, maxX: 4.45, minZ: -0.35, maxZ: 4.65 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'pedestal', minX: -0.78, maxX: 0.78, minZ: -0.62, maxZ: 0.92 },
  ];
  const charmPosition = new THREE.Vector3(0, 1.25, 0.15);

  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm #2 (Foam Bridge)',
      position: charmPosition.clone(),
      radius: 1.9,
      targetId: 'shrine_foam_bridge',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Sunmallow Orchard',
      position: new THREE.Vector3(0, 0.8, 4.45),
      radius: 1.9,
      targetId: 'sunmallow_orchard',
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
    syncShrineState(state: ShrineState | undefined, cleanedSurfaceIds: readonly string[]): void {
      const cleaned = new Set(cleanedSurfaceIds);
      const allClean =
        cleaned.has('shrine2:buoy_west') &&
        cleaned.has('shrine2:buoy_east') &&
        cleaned.has('shrine2:foam_chimes');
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

        const buoy = buoyGroups.get(id);
        if (buoy) {
          const targetY = clean ? 0.14 : 0.02;
          const bob = Math.sin(elapsed * 2.4 + (id === 'shrine2:buoy_west' ? 0 : 1.7)) * 0.03 * m;
          buoy.position.y += (targetY + bob - buoy.position.y) * Math.min(1, dt * 4);
        } else if (entry.bounceTimer > 0) {
          entry.bounceTimer = Math.max(0, entry.bounceTimer - dt);
          const p = 1 - entry.bounceTimer / 0.65;
          entry.propGroup.position.y = entry.baseY + Math.max(0, Math.sin(p * Math.PI * 2) * (1 - p) * 0.08 * m);
          if (entry.bounceTimer <= 0) entry.propGroup.position.y = entry.baseY;
        }
      }

      const chimesClean = (surfaces.get('shrine2:foam_chimes')?.handle.getCleanRatio() ?? 0) >= 0.95;
      chimeTubesGroup.rotation.z = chimesClean ? Math.sin(elapsed * 3.1) * 0.14 * m : 0;

      const unlocked = shrineCompleted || cleanCount === 3;
      const targetCharmY = unlocked ? 1.18 : 1.92;
      charmGroup.position.y += (targetCharmY - charmGroup.position.y) * Math.min(1, dt * 3.5);
      charmGroup.position.y += Math.sin(elapsed * 3.0) * 0.004 * m;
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
