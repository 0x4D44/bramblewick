import * as THREE from 'three';
import type {
  GrimeType,
  ShrineState,
  SurfaceMaskTier,
  SurfaceMaterialSound,
} from '../core/types';
import { SHRINE_TURNING_WHEEL_SURFACES } from '../data/farmstead';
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
  makePolarWashableDisc,
  mergeColoredGeometries,
  mergeWashableParts,
  transformGeometry,
  type ColoredGeoPart,
  type WashableSubPart,
} from './washableGeometry';

export interface ShrineTurningWheelBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly spawnPoint: THREE.Vector3;
  readonly spawnYaw: number;
  readonly charmWorldPos: THREE.Vector3;
  syncShrineState(state: ShrineState | undefined, cleanedSurfaceIds: ReadonlySet<string>): void;
  triggerSurfaceBounce(surfaceId: string): void;
  findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean;
  reuploadAllMasksToGpu(): void;
  update(dtSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

export const DEFAULT_SHRINE1_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'shrine1:wheel_west': { displayName: 'West Mill Waterwheel', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'shrine1:wheel_center': { displayName: 'Center Glazed Waterwheel', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'wood' },
  'shrine1:wheel_east': { displayName: 'East Mill Waterwheel', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'shrine1:sluice_arch': { displayName: 'Golden Sluice Archway', maskTier: 'medium', grimeType: 'sticky_glaze', material: 'stone' },
};

/**
 * Builds the sunlit handmade-toy **Shrine of the Turning Wheel** (`12 m x 12 m`):
 * - Flowing turquoise millstream channel beneath warm stone bridges
 * - 3 chunky wooden waterwheels (`wheel_west`, `wheel_center`, `wheel_east`) that
 *   physically spin continuously once washed spotless (zero stressful timers/resets!)
 * - Grand Sticky-Glaze `shrine1:sluice_arch` framing the Golden Kettle Charm pedestal
 * - Floating animated Golden Kettle Charm that descends & glows when all 4 surfaces shine!
 * Shares unified OpaquePBR & WashableSurfaceMaterial programs (0 new shader programs!).
 */
export function buildShrineTurningWheelScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): ShrineTurningWheelBuild {
  const root = new THREE.Group();
  root.name = 'ShrineTurningWheel';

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

  const canonicalMap = new Map(SHRINE_TURNING_WHEEL_SURFACES.map((s) => [s.surfaceId, s]));
  const getSpec = (surfaceId: string) => {
    const canonical = canonicalMap.get(surfaceId);
    const base = DEFAULT_SHRINE1_SURFACE_SPECS[surfaceId];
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
      castShadow?: boolean;
    },
    celebrationRadius = 0.95,
  ): KitchenSurfaceEntry => {
    const spec = getSpec(surfaceId);
    const handle = createWashableSurface({
      surfaceId,
      maskTier: spec.maskTier,
      grimeType: spec.grimeType,
      color: matOpts.color,
      map: matOpts.map ?? textures.whitePixel,
      bumpMap: null,
      roughness: matOpts.roughness ?? 0.68,
      metalness: matOpts.metalness ?? 0.04,
      vertexColors: true,
    });
    ensureWashUv1(geometry);
    ensureVertexColors(geometry);
    trackGeo(geometry);

    const mesh = new THREE.Mesh(geometry, handle.material);
    mesh.name = `washable:${surfaceId}`;
    mesh.userData.surfaceId = surfaceId;
    mesh.castShadow = matOpts.castShadow ?? true;
    mesh.receiveShadow = true;
    propGroup.add(mesh);

    propGroup.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(mesh);
    const worldCenter = new THREE.Vector3();
    box.getCenter(worldCenter);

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

  // Unified OpaquePBR materials (`map + vertexColors`, no bumpMap -> 0 new WebGL programs!)
  const cobbleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F4E8D2',
      map: textures.cobbleStone,
      vertexColors: true,
      roughness: 0.8,
    }),
  );
  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#52B7C8',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.14,
      metalness: 0.08,
    }),
  );
  const decorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.65,
    }),
  );
  const goldCharmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F8D158',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#F2B232',
      emissiveIntensity: 0.72,
      metalness: 0.82,
      roughness: 0.2,
    }),
  );

  // 1. Sunlit Stone Sanctuary Courtyard & Millstream Channel
  const floorGeo = ensureVertexColors(new THREE.BoxGeometry(11.6, 0.3, 10.6));
  floorGeo.translate(0, -0.15, 0.2);
  const floorMesh = new THREE.Mesh(trackGeo(floorGeo), cobbleMat);
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Turquoise flowing sluiceway channel running East-West right beneath the 3 waterwheels!
  const streamGeo = ensureVertexColors(new THREE.PlaneGeometry(10.6, 1.55));
  streamGeo.rotateX(-Math.PI / 2);
  const streamMesh = new THREE.Mesh(trackGeo(streamGeo), waterMat);
  streamMesh.position.set(0, 0.025, -2.55);
  root.add(streamMesh);

  // Sunlit stone walls, timber pergola eaves, ivy foliage & Golden Kettle Pedestal base (1 batched draw call!)
  const archParts: ColoredGeoPart[] = [
    // North stone sluice wall behind the 3 waterwheels
    { geometry: transformGeometry(new THREE.BoxGeometry(11.4, 3.6, 0.45), [0, 1.8, -3.55]), color: '#EFE5D2' },
    // West & East garden sanctuary low stone walls with ivy tops
    { geometry: transformGeometry(new THREE.BoxGeometry(0.45, 2.2, 10.4), [-5.6, 1.1, 0.2]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.45, 2.2, 10.4), [5.6, 1.1, 0.2]), color: '#E8DDC7' },
    // Overhead sunlit timber rafters
    { geometry: transformGeometry(new THREE.BoxGeometry(11.6, 0.24, 0.28), [0, 3.62, -3.2]), color: '#9E6E42' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.24, 3.6, 0.24), [-5.1, 1.8, -2.6]), color: '#9E6E42' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.24, 3.6, 0.24), [5.1, 1.8, -2.6]), color: '#9E6E42' },
    // Cheerful mossy ivy clusters draped across stone eaves
    { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.55, 1), [-4.6, 3.55, -3.2]), color: '#74AF5F' },
    { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.62, 1), [4.5, 3.55, -3.2]), color: '#74AF5F' },
    { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.48, 1), [-5.4, 2.25, 1.8]), color: '#83B86A' },
    { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.48, 1), [5.4, 2.25, 1.4]), color: '#83B86A' },
    // Wooden stream curb beams framing the millstream cleanly
    { geometry: transformGeometry(new THREE.BoxGeometry(10.6, 0.14, 0.16), [0, 0.07, -1.72]), color: '#A77442' },
    // Low sunlit south return stone threshold markers (never obstructs the south camera orbit!)
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.62, 0.42), [-1.25, 0.31, 5.05]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(0.42, 0.62, 0.42), [1.25, 0.31, 5.05]), color: '#E8DDC7' },
    { geometry: transformGeometry(new THREE.BoxGeometry(2.4, 0.08, 0.65), [0, 0.04, 5.05]), color: '#D7C3A1' },
    // Central carved stone shrine pedestal for the Golden Kettle Charm
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.55, 0.68, 0.72, 12), [0, 0.36, -0.35]), color: '#EFE5D2' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.62, 0.58, 0.1, 12), [0, 0.76, -0.35]), color: '#DFB153' },
  ];
  const archMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(archParts)), decorMat);
  archMesh.receiveShadow = true;
  archMesh.castShadow = true;
  root.add(archMesh);

  // =========================================================================
  // 2. THREE WASHABLE SPINNING WOODEN WATERWHEELS + GOLDEN SLUICE ARCH
  //    (100% unobstructed front-facing +Z geometry -> effortlessly hits 100%!)
  // =========================================================================
  const wheelSpinners = new Map<string, { pivot: THREE.Group; speed: number; targetSpeed: number }>();

  const buildWaterwheel = (surfaceId: string, wx: number): void => {
    const holder = new THREE.Group();
    holder.position.set(wx, 1.25, -2.72);
    root.add(holder);

    const spinPivot = new THREE.Group();
    holder.add(spinPivot);

    // 100% open front-facing wooden waterwheel ring around the brass hub (r in [0.18, 0.86]) with polar uv1!
    // Zero dead corners, zero polar singularity, and zero grime hidden beneath the central brass hub!
    const wheelDiscGeo = makePolarWashableDisc(new THREE.RingGeometry(0.18, 0.86, 20), 0.18, 0.86, 'xy');
    wheelDiscGeo.translate(0, 0, 0.11);

    const wheelBackParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.88, 0.88, 0.18, 20), [0, 0, 0], [Math.PI / 2, 0, 0]), color: '#9C6B42' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.18, 0.18, 0.32, 12), [0, 0, 0.04], [Math.PI / 2, 0, 0]), color: '#E2B252' },
    ];
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      wheelBackParts.push({
        geometry: transformGeometry(
          new THREE.BoxGeometry(0.14, 0.42, 0.24),
          [Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0],
          [0, 0, a + Math.PI / 2],
        ),
        color: '#B87E45',
      });
    }
    const backMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(wheelBackParts)), decorMat);
    backMesh.castShadow = true;
    spinPivot.add(backMesh);

    registerWashable(surfaceId, wheelDiscGeo, spinPivot, {
      color: '#DFAC72',
      map: textures.butcherBlock,
      roughness: 0.7,
      castShadow: false,
    }, 0.95);

    wheelSpinners.set(surfaceId, { pivot: spinPivot, speed: 0, targetSpeed: 0 });
  };

  buildWaterwheel('shrine1:wheel_west', -3.05);
  buildWaterwheel('shrine1:wheel_center', 0.0);
  buildWaterwheel('shrine1:wheel_east', 3.05);

  // 4. `shrine1:sluice_arch` — Grand carved stone archway crowning the central wheel (Sticky Glaze!)
  {
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -2.55);
    root.add(archGroup);

    const parts: WashableSubPart[] = [
      ...buildVisibleBoxParts({
        width: 0.42,
        height: 2.45,
        depth: 0.36,
        offsetX: -1.42,
        offsetY: 1.22,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 0.42,
        height: 2.45,
        depth: 0.36,
        offsetX: 1.42,
        offsetY: 1.22,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 3.35,
        height: 0.48,
        depth: 0.44,
        offsetY: 2.68,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
    ];
    // Clean solid stone backing behind the washable front face (recessed 6mm -> zero z-fighting!)
    const backing = new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: transformGeometry(new THREE.BoxGeometry(0.4, 2.44, 0.34), [-1.42, 1.22, -0.012]), color: '#E3D7C1' },
          { geometry: transformGeometry(new THREE.BoxGeometry(0.4, 2.44, 0.34), [1.42, 1.22, -0.012]), color: '#E3D7C1' },
          { geometry: transformGeometry(new THREE.BoxGeometry(3.32, 0.46, 0.42), [0, 2.68, -0.012]), color: '#E3D7C1' },
        ]),
      ),
      decorMat,
    );
    archGroup.add(backing);

    registerWashable('shrine1:sluice_arch', mergeWashableParts(parts), archGroup, {
      color: '#F5EAD6',
      map: textures.cobbleStone,
      roughness: 0.78,
      castShadow: true,
    }, 1.35);
  }

  // -------------------------------------------------------------------------
  // 3. Floating Animated Golden Kettle Charm on the Central Shrine Pedestal!
  // -------------------------------------------------------------------------
  const charmGroup = new THREE.Group();
  const charmWorldPos = new THREE.Vector3(0, 1.38, -0.35);
  charmGroup.position.copy(charmWorldPos);
  root.add(charmGroup);

  const charmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.SphereGeometry(0.2, 14, 12), [0, 0, 0], [0, 0, 0], [1.05, 0.88, 1.05]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.18, 0.032, 8, 16, Math.PI), [0, 0.14, 0]), color: '#FFF4B2' },
        { geometry: transformGeometry(new THREE.ConeGeometry(0.055, 0.18, 8), [0.22, 0.08, 0], [0, 0, -0.75]), color: '#F5C440' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.05, 8, 8), [0, 0.21, 0]), color: '#FFF8D6' },
      ]),
    ),
    goldCharmMat,
  );
  charmGroup.add(charmMesh);

  // Obstacles & POIs
  const roomBounds = { minX: -4.95, maxX: 4.95, minZ: -1.32, maxZ: 4.65 };
  const obstacles: KitchenObstacleBox[] = [
    { id: 'shrine_pedestal', minX: -0.72, maxX: 0.72, minZ: -1.02, maxZ: 0.32 },
  ];

  const pois: KitchenPoi[] = [
    {
      kind: 'shrine_charm',
      label: 'Golden Kettle Charm Pedestal',
      position: new THREE.Vector3(0, 1.0, -0.35),
      radius: 1.85,
      targetId: 'shrine_turning_wheel',
    },
    {
      kind: 'shrine_exit',
      label: 'Return to Farmstead Yard',
      position: new THREE.Vector3(0, 1.0, 4.55),
      radius: 1.75,
    },
  ];

  const spawnPoint = new THREE.Vector3(0, 0, 3.65);
  const spawnYaw = Math.PI; // Faces straight North toward all 3 Waterwheels & Golden Kettle Pedestal!

  let shrineCompleted = false;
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
    charmWorldPos,
    syncShrineState(state, cleanedSurfaceIds): void {
      shrineCompleted = Boolean(state?.completed);
      for (const [wheelId, spinner] of wheelSpinners.entries()) {
        const clean = cleanedSurfaceIds.has(wheelId) || (surfaces.get(wheelId)?.handle.getCleanRatio() ?? 0) >= 0.96;
        spinner.targetSpeed = clean ? 1.85 : 0;
      }
    },
    triggerSurfaceBounce(surfaceId: string): void {
      const entry = surfaces.get(surfaceId);
      if (entry) {
        entry.bounceTimer = 0.65;
      }
      const spinner = wheelSpinners.get(surfaceId);
      if (spinner) {
        spinner.targetSpeed = 1.85;
      }
    },
    findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean {
      const entry = surfaces.get(surfaceId);
      if (!entry) return false;
      const dirtyUv = uvOverride ?? entry.handle.findDirtyUvCenter();
      if (!dirtyUv) return false;
      if (findWorldPointForWashUv(entry.mesh, dirtyUv.u, dirtyUv.v, out)) {
        return true;
      }
      out.copy(entry.worldCenter);
      return true;
    },
    reuploadAllMasksToGpu(): void {
      for (const entry of surfaces.values()) {
        entry.handle.reuploadToGpu();
      }
    },
    update(dtSec: number, reducedMotion: boolean): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      for (const entry of surfaces.values()) {
        entry.handle.update(dt);
        if (entry.bounceTimer > 0) {
          entry.bounceTimer = Math.max(0, entry.bounceTimer - dt);
          const p = 1 - entry.bounceTimer / 0.65;
          const amp = reducedMotion ? 0.02 : 0.08;
          entry.propGroup.position.y = entry.baseY + Math.max(0, Math.sin(p * Math.PI * 2) * (1 - p) * amp);
          if (entry.bounceTimer <= 0) entry.propGroup.position.y = entry.baseY;
        }
      }

      // Spin every cleaned waterwheel joyfully & continuously (zero timers, zero resets!)
      for (const [wheelId, spinner] of wheelSpinners.entries()) {
        if ((surfaces.get(wheelId)?.handle.getCleanRatio() ?? 0) >= 0.96) {
          spinner.targetSpeed = 1.85;
        }
        spinner.speed += (spinner.targetSpeed - spinner.speed) * Math.min(1, dt * 3.5);
        spinner.pivot.rotation.z -= spinner.speed * dt * (reducedMotion ? 0.45 : 1.0);
      }

      // Golden Kettle Charm hovers & glows brightly once the Shrine is awakened!
      const targetY = shrineCompleted ? 1.24 : 2.15;
      charmGroup.position.y += (targetY + Math.sin(elapsed * 2.6) * 0.09 * m - charmGroup.position.y) * Math.min(1, dt * 4);
      charmGroup.rotation.y += dt * (shrineCompleted ? 1.5 : 0.45) * m;
      const charmScale = shrineCompleted ? 1.15 : 0.72;
      charmGroup.scale.set(charmScale, charmScale, charmScale);
      goldCharmMat.emissiveIntensity = shrineCompleted ? 1.15 + Math.sin(elapsed * 5) * 0.25 : 0.35;
    },
    dispose(): void {
      for (const entry of surfaces.values()) entry.handle.dispose();
      surfaces.clear();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
