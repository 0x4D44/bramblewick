import * as THREE from 'three';
import type { GrimeType, SurfaceMaskTier, SurfaceMaterialSound } from '../core/types';
import { KITCHEN_SURFACE_MAP } from '../data/kitchen';
import { PERSONAL_DETAILS } from '../data/personal';
import type { KitchenTextureLibrary } from '../render/textures';
import {
  createWashableSurface,
  type WashableSurfaceHandle,
} from '../render/washableMaterial';
import { createTeaTraySet, type TeaTrayRig } from './characters';
import {
  applyWarmVertexAo,
  buildVisibleBoxParts,
  ensureVertexColors,
  ensureWashUv1,
  findWorldPointForWashUv,
  mergeColoredGeometries,
  mergeStaticGeometries,
  mergeWashableParts,
  transformGeometry,
  type ColoredGeoPart,
  type WashableSubPart,
} from './washableGeometry';

export interface KitchenSurfaceEntry {
  readonly surfaceId: string;
  readonly displayName: string;
  readonly maskTier: SurfaceMaskTier;
  readonly grimeType: GrimeType;
  readonly materialSound: SurfaceMaterialSound;
  readonly handle: WashableSurfaceHandle;
  readonly mesh: THREE.Mesh;
  readonly propGroup: THREE.Group;
  readonly worldCenter: THREE.Vector3;
  readonly celebrationRadius: number;
  bounceTimer: number;
  baseY: number;
}

export interface KitchenObstacleBox {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export type KitchenPoiKind =
  | 'tea_table'
  | 'bram'
  | 'pip'
  | 'disaster_plaque'
  | 'roast_machine'
  | 'workbench'
  | 'stove_meals'
  | 'dutch_door_exit'
  | 'yard_to_kitchen'
  | 'yard_workbench'
  | 'yard_bed'
  | 'yard_orchard_gate'
  | 'creature_barnaby'
  | 'creature_pet'
  | 'orchard_to_yard'
  | 'orchard_bridge_shortcut'
  | 'harbour_to_yard'
  | 'harbour_cliff_shortcut'
  | 'greenhouse_canopy_shortcut'
  | 'peak_cablecar_shortcut'
  | 'enter_region'
  | 'enter_shrine'
  | 'sticky_note'
  | 'shrine_charm'
  | 'shrine_exit';

export interface KitchenPoi {
  readonly kind: KitchenPoiKind;
  readonly label: string;
  readonly position: THREE.Vector3;
  readonly radius: number;
  /** Optional target ID (e.g. bedId, creatureId, shrineId) for Stage 2 interactions. */
  readonly targetId?: string;
}

export interface KitchenSceneBuild {
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly teaTray: TeaTrayRig;
  readonly bramAnchor: THREE.Vector3;
  readonly bramYaw: number;
  readonly marenSpawn: THREE.Vector3;
  readonly marenSpawnYaw: number;
  readonly roastChimneyTop: THREE.Vector3;
  syncCurioTeacups?(foundIds: readonly string[]): void;
  setEndingCompleted?(completed: boolean): void;
  triggerSurfaceBounce(surfaceId: string): void;
  findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean;
  reuploadAllMasksToGpu(): void;
  update(dtSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

export interface KitchenSurfaceConfigOverride {
  readonly surfaceId: string;
  readonly displayName?: string;
  readonly maskTier?: SurfaceMaskTier;
  readonly grimeType?: GrimeType;
  readonly material?: SurfaceMaterialSound;
}

/**
 * Fallback lookup aligned with `src/data/kitchen.ts`.
 */
export const DEFAULT_KITCHEN_SURFACE_SPECS: Readonly<
  Record<string, { displayName: string; maskTier: SurfaceMaskTier; grimeType: GrimeType; material: SurfaceMaterialSound }>
> = {
  'kitchen:sink': { displayName: 'Belfast Ceramic Sink', maskTier: 'medium', grimeType: 'roast_grime', material: 'ceramic' },
  'kitchen:stove': { displayName: 'Cast-Iron Range & Stove', maskTier: 'medium', grimeType: 'roast_grime', material: 'enamel' },
  'kitchen:tea_table': { displayName: 'Oak Kitchen Tea Table', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'kitchen:roast_machine': { displayName: 'Sunday Roast 2.0', maskTier: 'hero', grimeType: 'roast_grime', material: 'copper' },
  'kitchen:copper_kettle': { displayName: "Gran's Copper Kettle", maskTier: 'small', grimeType: 'roast_grime', material: 'copper' },
  'kitchen:pantry_cupboards': { displayName: 'Sage Pantry Cupboards', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'kitchen:spice_shelf': { displayName: 'Spice Shelf & Plaque', maskTier: 'small', grimeType: 'roast_grime', material: 'wood' },
  'kitchen:butcher_counter': { displayName: 'Oak Butcher-Block Counter', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'kitchen:window_hearth': { displayName: 'Cottage Window & Sill', maskTier: 'medium', grimeType: 'roast_grime', material: 'ceramic' },
  'kitchen:dutch_door': { displayName: 'Sage Dutch Garden Door', maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
  'kitchen:floor_tiles': { displayName: 'Terracotta Kitchen Floor', maskTier: 'hero', grimeType: 'roast_grime', material: 'terracotta' },
  'kitchen:workbench_nook': { displayName: "Bram's Tinkering Bench", maskTier: 'medium', grimeType: 'roast_grime', material: 'wood' },
};

/**
 * Builds the complete sunlit handmade-toy Farmhouse Kitchen diorama with all
 * 12 washable props, sculpted architectural details, garden vista, collision
 * bounds, and the Kitchen Tea Table holding Her Bee Mug & His Tin Tankard.
 */
export function buildFarmhouseKitchenScene(
  textures: KitchenTextureLibrary,
  overrides?: readonly KitchenSurfaceConfigOverride[],
): KitchenSceneBuild {
  const root = new THREE.Group();
  root.name = 'FarmhouseKitchen';

  const overrideMap = new Map<string, KitchenSurfaceConfigOverride>();
  if (overrides) {
    for (const o of overrides) {
      overrideMap.set(o.surfaceId, o);
    }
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

  const getSpec = (surfaceId: string) => {
    const canonical = KITCHEN_SURFACE_MAP.get(surfaceId);
    const fallback = DEFAULT_KITCHEN_SURFACE_SPECS[surfaceId];
    const ov = overrideMap.get(surfaceId);
    return {
      displayName: ov?.displayName ?? canonical?.displayName ?? fallback.displayName,
      maskTier: ov?.maskTier ?? canonical?.maskTier ?? fallback.maskTier,
      grimeType: ov?.grimeType ?? canonical?.grimeType ?? fallback.grimeType,
      material: ov?.material ?? canonical?.material ?? fallback.material,
    };
  };

  const registerWashableMesh = (
    surfaceId: string,
    geometry: THREE.BufferGeometry,
    propGroup: THREE.Group,
    matOpts: {
      color?: THREE.ColorRepresentation;
      map?: THREE.Texture | null;
      bumpMap?: THREE.Texture | null;
      bumpScale?: number;
      roughness?: number;
      metalness?: number;
      vertexColors?: boolean;
      organicBorder?: boolean;
    },
    celebrationRadius = 0.7,
  ): KitchenSurfaceEntry => {
    const spec = getSpec(surfaceId);
    const handle = createWashableSurface({
      surfaceId,
      maskTier: spec.maskTier,
      grimeType: spec.grimeType,
      color: matOpts.color,
      map: matOpts.map ?? textures.whitePixel,
      bumpMap: null, // Unified washable shader signature (map + vertexColors, 1 program for ALL 12 surfaces!)
      roughness: matOpts.roughness,
      metalness: matOpts.metalness,
      vertexColors: true,
      organicBorder: matOpts.organicBorder ?? false,
    });

    ensureWashUv1(geometry);
    ensureVertexColors(geometry);
    trackGeo(geometry);

    const mesh = new THREE.Mesh(geometry, handle.material);
    mesh.name = `washable:${surfaceId}`;
    mesh.userData.surfaceId = surfaceId;
    // Only prominent standing 3D props need shadow-map passes (wall-flush trims & floor skip shadow pass)
    mesh.castShadow =
      surfaceId !== 'kitchen:floor_tiles' &&
      surfaceId !== 'kitchen:window_hearth' &&
      surfaceId !== 'kitchen:dutch_door' &&
      surfaceId !== 'kitchen:spice_shelf' &&
      surfaceId !== 'kitchen:copper_kettle';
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

  // -------------------------------------------------------------------------
  // Unified OpaquePBR Materials (ALL use `map + vertexColors`, NO bumpMap ->
  // compiles to ONE SINGLE WebGL shader program across the entire kitchen!)
  // -------------------------------------------------------------------------
  const plasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F4EDE0',
      map: textures.plasterWall,
      vertexColors: true,
      roughness: 0.88,
    }),
  );
  const outerTerracottaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F5E7DA',
      map: textures.terracottaFloor,
      vertexColors: true,
      roughness: 0.72,
    }),
  );
  const oakBeamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#A77442',
      map: textures.butcherBlock,
      vertexColors: true,
      roughness: 0.74,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#E2B252',
      map: textures.whitePixel,
      vertexColors: true,
      metalness: 0.82,
      roughness: 0.25,
    }),
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#D47D4A',
      map: textures.hammeredCopper,
      vertexColors: true,
      metalness: 0.78,
      roughness: 0.28,
    }),
  );
  const castIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#393B3D',
      map: textures.whitePixel,
      vertexColors: true,
      metalness: 0.45,
      roughness: 0.55,
    }),
  );
  const skyBackdropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#CDEBF5',
      emissive: '#CDEBF5',
      emissiveIntensity: 0.85,
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 1.0,
    }),
  );
  const meadowBackdropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8CC16B',
      emissive: '#58823F',
      emissiveIntensity: 0.45,
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.92,
    }),
  );
  const sunbeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#FFF5D0',
      map: textures.whitePixel,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Batch static architectural & decorative geometries by material (target ~60-80 total draw calls!)
  const oakStaticGeos: THREE.BufferGeometry[] = [];
  const brassStaticGeos: THREE.BufferGeometry[] = [];
  const ironStaticGeos: THREE.BufferGeometry[] = [];
  const copperStaticGeos: THREE.BufferGeometry[] = [];
  const borderTileGeos: THREE.BufferGeometry[] = [];
  const paintedDecorParts: ColoredGeoPart[] = [];
  const paintedDecorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.62,
    }),
  );

  const pushTranslated = (
    list: THREE.BufferGeometry[],
    geom: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void => {
    const m = new THREE.Matrix4()
      .makeTranslation(x, y, z)
      .multiply(new THREE.Matrix4().makeRotationY(ry))
      .multiply(new THREE.Matrix4().makeRotationX(rx))
      .multiply(new THREE.Matrix4().makeRotationZ(rz));
    geom.applyMatrix4(m);
    list.push(geom);
  };

  // -------------------------------------------------------------------------
  // Room Shell: Warm Whitewashed Plaster Walls + Sunny Meadow Outside Window
  // Room dimensions: X in [-4.4, 4.4] (8.8 m), Z in [-3.6, 3.6] (7.2 m), H = 3.5 m
  // -------------------------------------------------------------------------
  const shellGroup = new THREE.Group();
  shellGroup.name = 'KitchenArchitecture';
  root.add(shellGroup);

  // Outer perimeter clean terracotta border strips around the central washable floor zone
  // Central washable floor occupies X in [-2.68, 1.48], Z in [-2.38, 2.38] -> ZERO overlap!
  const addBorderTileStrip = (cx: number, cz: number, w: number, d: number): void => {
    const g = new THREE.PlaneGeometry(w, d);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, uv.getX(i) * (w / 2.2), uv.getY(i) * (d / 2.2));
    }
    pushTranslated(borderTileGeos, g, cx, 0, cz, -Math.PI / 2, 0, 0);
  };

  // North strip (Z in [-3.6, -2.38]), South strip (Z in [2.38, 3.6]), West strip (X in [-4.4, -2.68]), East strip (X in [1.48, 4.4])
  addBorderTileStrip(0, -2.99, 8.8, 1.22);
  addBorderTileStrip(0, 2.99, 8.8, 1.22);
  addBorderTileStrip(-3.54, 0, 1.72, 4.76);
  addBorderTileStrip(2.94, 0, 2.92, 4.76);
  const borderTilesMesh = new THREE.Mesh(trackGeo(mergeStaticGeometries(borderTileGeos)), outerTerracottaMat);
  borderTilesMesh.receiveShadow = true;
  shellGroup.add(borderTilesMesh);

  // Diorama wooden base plinth rim merged into paintedDecorParts (0 extra draw calls!)
  paintedDecorParts.push({
    geometry: transformGeometry(new THREE.BoxGeometry(9.2, 0.28, 7.6), [0, -0.15, 0]),
    color: '#8C623D',
  });

  // North Wall (split around the sunny central cottage window opening X in [-1.05, 1.05], Y in [1.15, 2.65])
  const northWallParts: THREE.BufferGeometry[] = [];
  pushTranslated(northWallParts, new THREE.BoxGeometry(3.35, 3.5, 0.26), -2.725, 1.75, -3.65);
  pushTranslated(northWallParts, new THREE.BoxGeometry(3.35, 3.5, 0.26), 2.725, 1.75, -3.65);
  pushTranslated(northWallParts, new THREE.BoxGeometry(2.1, 1.15, 0.26), 0, 0.575, -3.65);
  pushTranslated(northWallParts, new THREE.BoxGeometry(2.1, 0.85, 0.26), 0, 3.075, -3.65);
  // West Wall (solid whitewashed cottage stone)
  pushTranslated(northWallParts, new THREE.BoxGeometry(0.26, 3.5, 7.46), -4.45, 1.75, 0);
  // East Wall (split around Sage Dutch Door opening Z in [-1.7, -0.4], Y in [0, 2.38])
  pushTranslated(northWallParts, new THREE.BoxGeometry(0.26, 3.5, 2.02), 4.45, 1.75, -2.71);
  pushTranslated(northWallParts, new THREE.BoxGeometry(0.26, 3.5, 4.12), 4.45, 1.75, 1.66);
  pushTranslated(northWallParts, new THREE.BoxGeometry(0.26, 1.12, 1.32), 4.45, 2.94, -1.05);
  // Low cozy South diorama wainscoting rail (keeps camera view 100% open & inviting!)
  pushTranslated(northWallParts, new THREE.BoxGeometry(8.9, 0.42, 0.22), 0, 0.21, 3.65);

  const wallsMesh = new THREE.Mesh(trackGeo(mergeStaticGeometries(northWallParts)), plasterMat);
  wallsMesh.receiveShadow = true;
  wallsMesh.castShadow = false;
  shellGroup.add(wallsMesh);

  // Warm honey-oak ceiling rafters, baseboard wainscoting rails, and window lintel
  for (const bx of [-3.1, -1.1, 1.1, 3.1]) {
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.22, 0.22, 7.2), bx, 3.42, 0);
  }
  pushTranslated(oakStaticGeos, new THREE.BoxGeometry(8.8, 0.24, 0.24), 0, 3.42, -3.45);
  pushTranslated(oakStaticGeos, new THREE.BoxGeometry(8.9, 0.14, 0.28), 0, 0.45, 3.65); // South curb cap
  pushTranslated(oakStaticGeos, new THREE.BoxGeometry(8.7, 0.16, 0.08), 0, 0.08, -3.5); // North skirting
  pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.08, 0.16, 7.1), -4.3, 0.08, 0); // West skirting

  // Cheerful sunlit meadow vista strictly OUTSIDE the north bay window (z < -4.2, north wall is z = -3.65!)
  const skyPanel = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.PlaneGeometry(7.5, 4.2))), skyBackdropMat);
  skyPanel.name = 'exterior:skyPanel';
  skyPanel.position.set(0, 2.2, -6.2);
  shellGroup.add(skyPanel);

  const meadowHill = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.SphereGeometry(3.2, 20, 12))), meadowBackdropMat);
  meadowHill.name = 'exterior:meadowHill';
  meadowHill.scale.set(2.1, 0.36, 0.22);
  meadowHill.position.set(0.4, 0.85, -5.65);
  shellGroup.add(meadowHill);

  // Little apple tree canopy peeking cheerfully outside the north window (front edge z = -4.25 < -3.65!)
  const treeCanopy = new THREE.Mesh(
    trackGeo(ensureVertexColors(new THREE.SphereGeometry(0.85, 14, 12), '#70AA59')),
    meadowBackdropMat,
  );
  treeCanopy.name = 'exterior:treeCanopy';
  treeCanopy.position.set(-1.1, 2.15, -5.1);
  shellGroup.add(treeCanopy);

  // Warm East porch backdrop visible through the upper glass panes of the Dutch Door
  const eastSky = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.PlaneGeometry(4.5, 4.0))), skyBackdropMat);
  eastSky.name = 'exterior:eastSky';
  eastSky.rotation.y = -Math.PI / 2;
  eastSky.position.set(6.2, 2.0, -1.05);
  shellGroup.add(eastSky);

  // Soft slanting golden morning sunbeam sheets pouring in through the north window
  const beamGeo = trackGeo(new THREE.PlaneGeometry(1.85, 3.6));
  const beam1 = new THREE.Mesh(beamGeo, sunbeamMat);
  beam1.position.set(-0.1, 1.55, -2.05);
  beam1.rotation.set(0.58, 0.22, -0.14);
  shellGroup.add(beam1);

  // Cozy oval braided kitchen rug near South entrance
  const rugMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.braidedRug,
      vertexColors: true,
      roughness: 0.92,
    }),
  );
  const southRug = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.CylinderGeometry(0.98, 0.98, 0.014, 28))), rugMat);
  southRug.scale.set(1.42, 1, 0.78);
  southRug.position.set(-0.35, 0.008, 2.95);
  southRug.receiveShadow = true;
  shellGroup.add(southRug);

  // Wall-mounted copper saucepan rail high above the stove mantle (clear of ALL camera orbit sightlines!)
  pushTranslated(ironStaticGeos, new THREE.CylinderGeometry(0.018, 0.018, 1.44, 10), -2.35, 2.84, -3.34, 0, 0, Math.PI / 2);
  for (const px of [-2.82, -2.35, -1.88]) {
    pushTranslated(brassStaticGeos, new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8), px, 2.74, -3.34);
    pushTranslated(copperStaticGeos, new THREE.CylinderGeometry(0.14, 0.13, 0.06, 16), px, 2.52, -3.32, Math.PI / 2, 0, 0);
  }

  // =========================================================================
  // THE 12 WASHABLE KITCHEN SURFACES (EXACT IDs MATCHING src/data/kitchen.ts)
  // =========================================================================

  // -------------------------------------------------------------------------
  // 1. `kitchen:sink` — Belfast Ceramic Sink (First splash target straight ahead!)
  // -------------------------------------------------------------------------
  {
    const sinkGroup = new THREE.Group();
    sinkGroup.position.set(0.0, 0, -2.96);
    root.add(sinkGroup);

    const parts: WashableSubPart[] = [
      // 100% unobstructed front-facing cabinet, Belfast ceramic apron & tiled splashback
      // (flat sink deck under basinInner stays clean gleaming ceramic so zero grime hides under the basin!)
      ...buildVisibleBoxParts({
        width: 1.48,
        height: 0.56,
        depth: 0.82,
        offsetY: 0.28,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 1.46,
        height: 0.34,
        depth: 0.84,
        offsetY: 0.73,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 1.1,
        bottomAo: 0.1,
      }),
      ...buildVisibleBoxParts({
        width: 1.52,
        height: 0.18,
        depth: 0.08,
        offsetY: 0.98,
        offsetZ: -0.38,
        faces: { pz: true, py: false, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.2,
        bottomAo: 0.08,
      }),
    ];
    // Clean solid ceramic sink deck (recessed 6mm behind front apron to prevent any z-fighting) + side cheeks
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.44, 0.04, 0.825), [0, 0.88, -2.968]), color: '#F6EEDF' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 0.9, 0.81), [-0.73, 0.45, -2.965]), color: '#EFE6D5' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 0.9, 0.81), [0.73, 0.45, -2.965]), color: '#EFE6D5' },
    );

    registerWashableMesh(
      'kitchen:sink',
      mergeWashableParts(parts),
      sinkGroup,
      {
        color: '#FBF5E8',
        map: textures.ceramicGlaze,
        roughness: 0.26,
        metalness: 0.04,
      },
      0.85,
    );

    // Sculpted basin liner, curved brass gooseneck tap, handles & lemon soap batched cleanly!
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(0.92, 0.04, 0.52), [0, 0.895, -2.92]), color: '#FFF8EA' },
      {
        geometry: transformGeometry(new THREE.CapsuleGeometry(0.032, 0.055, 6, 10), [0.56, 0.935, -2.91], [0, 0, Math.PI / 2]),
        color: '#F3D26C',
      },
    );

    const tapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.9, -3.22),
      new THREE.Vector3(0, 1.18, -3.2),
      new THREE.Vector3(0, 1.24, -3.06),
      new THREE.Vector3(0, 1.12, -2.98),
    ]);
    brassStaticGeos.push(new THREE.TubeGeometry(tapCurve, 14, 0.022, 10, false));

    for (const hx of [-0.14, 0.14]) {
      pushTranslated(brassStaticGeos, new THREE.CylinderGeometry(0.025, 0.028, 0.08, 10), hx, 0.94, -3.22);
      pushTranslated(brassStaticGeos, new THREE.BoxGeometry(0.09, 0.022, 0.022), hx, 0.98, -3.22);
    }
  }

  // -------------------------------------------------------------------------
  // 2. `kitchen:stove` — Cast-Iron Range & Stove (North-West beside Sink)
  // -------------------------------------------------------------------------
  {
    const stoveGroup = new THREE.Group();
    stoveGroup.position.set(-2.35, 0, -2.92);
    root.add(stoveGroup);

    const parts: WashableSubPart[] = [
      // 100% unobstructed front Aga range face + tall stone hearth backsplash
      // (hob top beneath hotplates & copper kettle stays clean enamel so zero grime hides under hotplates!)
      ...buildVisibleBoxParts({
        width: 1.58,
        height: 0.94,
        depth: 0.94,
        offsetY: 0.47,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 1.66,
        height: 1.24,
        depth: 0.22,
        offsetY: 1.56,
        offsetZ: -0.36,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.95,
        bottomAo: 0.1,
      }),
    ];
    // Clean solid enamelled hob top (recessed 6mm behind front panel -> zero z-fighting) + side cheeks
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.56, 0.04, 0.925), [-2.35, 0.92, -2.928]), color: '#E8E0CD' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 0.94, 0.925), [-3.14, 0.47, -2.928]), color: '#E2DAC6' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 0.94, 0.925), [-1.56, 0.47, -2.928]), color: '#E2DAC6' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 1.24, 0.21), [-3.18, 1.56, -3.285]), color: '#E5DFCE' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 1.24, 0.21), [-1.52, 1.56, -3.285]), color: '#E5DFCE' },
    );

    registerWashableMesh(
      'kitchen:stove',
      mergeWashableParts(parts),
      stoveGroup,
      {
        color: '#E5DFCE',
        map: textures.ceramicGlaze,
        roughness: 0.28,
        metalness: 0.08,
      },
      0.95,
    );

    // Non-washable sculptural stove details: twin rounded cast-iron oven doors, brass towel rail & hotplates!
    for (const dx of [-0.36, 0.36]) {
      pushTranslated(ironStaticGeos, new THREE.BoxGeometry(0.54, 0.44, 0.05), -2.35 + dx, 0.44, -2.44);
      pushTranslated(brassStaticGeos, new THREE.CylinderGeometry(0.016, 0.016, 0.32, 10), -2.35 + dx, 0.56, -2.39, 0, 0, Math.PI / 2);
      // Chrome-iron Aga domed hotplate lids on top
      pushTranslated(ironStaticGeos, new THREE.CylinderGeometry(0.24, 0.26, 0.05, 18), -2.35 + dx, 0.965, -2.9);
    }
    // Signature brass front tea-towel rail along the range
    pushTranslated(brassStaticGeos, new THREE.CylinderGeometry(0.018, 0.018, 1.48, 10), -2.35, 0.84, -2.36, 0, 0, Math.PI / 2);
    // Warm timber mantle shelf above stove
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(1.76, 0.12, 0.34), -2.35, 2.22, -3.26);
  }

  // -------------------------------------------------------------------------
  // 5. `kitchen:copper_kettle` — Gran's Copper Kettle sitting on the Range Hob!
  // -------------------------------------------------------------------------
  {
    const kettleGroup = new THREE.Group();
    kettleGroup.position.set(-1.96, 0.99, -2.86);
    root.add(kettleGroup);

    const kettleStaticProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.18, 0.0),
      new THREE.Vector2(0.22, 0.08),
      new THREE.Vector2(0.2, 0.2),
      new THREE.Vector2(0.12, 0.28),
      new THREE.Vector2(0.13, 0.31),
      new THREE.Vector2(0.04, 0.33),
      new THREE.Vector2(0.0, 0.35),
    ];
    // Outward-facing kettle body ONLY (zero flat underside cap resting on stove hob!)
    const kettleWashableProfile = [
      new THREE.Vector2(0.18, 0.0),
      new THREE.Vector2(0.22, 0.08),
      new THREE.Vector2(0.2, 0.2),
      new THREE.Vector2(0.12, 0.28),
      new THREE.Vector2(0.13, 0.31),
      new THREE.Vector2(0.04, 0.33),
    ];
    // Front 180-deg washable copper arc facing straight into kitchen (+Z) + clean copper wall-facing back!
    const kettleGeo = applyWarmVertexAo(
      new THREE.LatheGeometry(kettleWashableProfile, 18, -Math.PI * 0.5, Math.PI),
      0,
      0.33,
      0.16,
    );
    registerWashableMesh(
      'kitchen:copper_kettle',
      kettleGeo,
      kettleGroup,
      {
        color: '#DE8752',
        map: textures.hammeredCopper,
        metalness: 0.78,
        roughness: 0.26,
      },
      0.42,
    );

    // Sculpted back shell, lid knob cap, arched brass handle & curved spout merged into 1 single kettle trim mesh!
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.17, 0.1, 0),
      new THREE.Vector3(0.28, 0.17, 0),
      new THREE.Vector3(0.32, 0.29, 0),
    ]);
    const kettleTrimMesh = new THREE.Mesh(
      trackGeo(
        mergeColoredGeometries([
          { geometry: new THREE.LatheGeometry(kettleStaticProfile, 14, Math.PI * 0.5, Math.PI), color: '#FFFFFF' },
          { geometry: transformGeometry(new THREE.CylinderGeometry(0.045, 0.045, 0.025, 10), [0, 0.338, 0]), color: '#FFE4A8' },
          { geometry: transformGeometry(new THREE.TorusGeometry(0.17, 0.018, 8, 18, Math.PI), [0, 0.28, 0]), color: '#FFE4A8' },
          { geometry: new THREE.TubeGeometry(spoutCurve, 10, 0.025, 8, false), color: '#FFFFFF' },
        ]),
      ),
      copperMat,
    );
    kettleGroup.add(kettleTrimMesh);
  }

  // -------------------------------------------------------------------------
  // 8. `kitchen:butcher_counter` — Oak Butcher-Block Counter (North-East)
  // -------------------------------------------------------------------------
  {
    const counterGroup = new THREE.Group();
    counterGroup.position.set(2.2, 0, -2.92);
    root.add(counterGroup);

    const parts: WashableSubPart[] = [
      // Room-facing sage base + wide honey-oak butcher-block top (narrow overhanging rim stays clean oak!)
      ...buildVisibleBoxParts({
        width: 2.02,
        height: 0.82,
        depth: 0.86,
        offsetY: 0.41,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 2.1,
        height: 0.11,
        depth: 0.94,
        offsetY: 0.875,
        faces: { pz: false, px: false, nx: false, py: true, nz: false, ny: false },
        uvScale: 1.15,
        bottomAo: 0.08,
      }),
    ];
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(2.1, 0.105, 0.93), [2.2, 0.872, -2.92]), color: '#CE995E' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 0.93, 0.88), [1.18, 0.465, -2.92]), color: '#C7965D' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.04, 0.93, 0.88), [3.22, 0.465, -2.92]), color: '#C7965D' },
    );

    registerWashableMesh(
      'kitchen:butcher_counter',
      mergeWashableParts(parts),
      counterGroup,
      {
        color: '#EBD3B4',
        map: textures.butcherBlock,
        roughness: 0.64,
        metalness: 0.02,
      },
      0.92,
    );

    // Turned brass cupboard knobs + stoneware utensil crock batched cleanly!
    for (const kx of [-0.65, -0.15, 0.35, 0.78]) {
      pushTranslated(brassStaticGeos, new THREE.SphereGeometry(0.028, 10, 8), 2.2 + kx, 0.62, -2.47);
    }
    paintedDecorParts.push({
      geometry: transformGeometry(new THREE.CylinderGeometry(0.085, 0.095, 0.2, 14), [2.95, 1.03, -3.07]),
      color: '#FFF8EA',
    });
    for (const angle of [-0.2, 0.05, 0.26]) {
      pushTranslated(oakStaticGeos, new THREE.CylinderGeometry(0.012, 0.012, 0.28, 8), 2.95 + angle * 0.14, 1.18, -3.07, 0, 0, angle);
    }
  }

  // -------------------------------------------------------------------------
  // 7. `kitchen:spice_shelf` — Spice Shelf & Infamous Meringue Plaque Wall!
  //    (Driven directly from PERSONAL_DETAILS.infamousDisaster!)
  // -------------------------------------------------------------------------
  {
    const spiceGroup = new THREE.Group();
    spiceGroup.position.set(2.2, 1.72, -3.36);
    root.add(spiceGroup);

    const parts: WashableSubPart[] = [
      // Unobstructed left spice backboard (never hidden behind the Meringue Plaque!) + wide lower shelf
      ...buildVisibleBoxParts({
        width: 0.82,
        height: 0.66,
        depth: 0.08,
        offsetX: -0.42,
        offsetY: 0.08,
        offsetZ: -0.09,
        faces: { pz: true, py: false, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.0,
        bottomAo: 0.08,
      }),
      ...buildVisibleBoxParts({
        width: 1.7,
        height: 0.07,
        depth: 0.26,
        offsetY: -0.24,
        offsetZ: 0.02,
        faces: { pz: true, py: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.1,
        bottomAo: 0.06,
      }),
    ];
    // Clean oak backing behind the Meringue Plaque + upper cornice shelf
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.86, 0.72, 0.08), 2.61, 1.8, -3.45);
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(1.7, 0.07, 0.24), 2.2, 2.14, -3.35);

    registerWashableMesh(
      'kitchen:spice_shelf',
      mergeWashableParts(parts),
      spiceGroup,
      {
        color: '#D9A770',
        map: textures.butcherBlock,
        roughness: 0.66,
      },
      0.65,
    );

    // The tiny framed wall plaque commemorating `PERSONAL_DETAILS.infamousDisaster`!
    const plaqueTex = textures.createDisasterPlaqueTexture(PERSONAL_DETAILS.infamousDisaster);
    const plaqueMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: plaqueTex,
        vertexColors: true,
        roughness: 0.52,
      }),
    );
    const plaque = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.BoxGeometry(0.66, 0.34, 0.03))), plaqueMat);
    plaque.position.set(0.32, 0.11, -0.03);
    spiceGroup.add(plaque);

    // Comical little forgotten meringue crescent clinging to the corner behind the shelf!
    for (const [mx, my, mr] of [[0.68, 0.3, 0.065], [0.74, 0.27, 0.05], [0.64, 0.25, 0.045]]) {
      paintedDecorParts.push({
        geometry: transformGeometry(new THREE.SphereGeometry(mr, 10, 8), [2.2 + mx, 1.72 + my, -3.38]),
        color: '#FFFDF7',
      });
    }

    // Cheerful row of colourful hand-painted spice jars on the lower shelf
    const jarColors = ['#D95B48', '#E9B949', '#6CA678', '#A37BC0', '#E28A47'];
    for (let i = 0; i < jarColors.length; i += 1) {
      const jx = 2.2 - 0.62 + i * 0.145;
      paintedDecorParts.push(
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.045, 0.048, 0.14, 12), [jx, 1.59, -3.32]),
          color: jarColors[i],
        },
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.035, 0.032, 0.032, 10), [jx, 1.67, -3.32]),
          color: '#A77442',
        },
      );
    }
  }

  // -------------------------------------------------------------------------
  // 9. `kitchen:window_hearth` — Cottage Window & Sunny Herb Sill (North Bay)
  // -------------------------------------------------------------------------
  {
    const winGroup = new THREE.Group();
    winGroup.position.set(0.0, 1.88, -3.44);
    root.add(winGroup);

    const parts: WashableSubPart[] = [
      // Wide sunlit ceramic/stone window sill & room-facing window casing/mullions (100% reachable!)
      ...buildVisibleBoxParts({
        width: 2.34,
        height: 0.12,
        depth: 0.34,
        offsetY: -0.74,
        offsetZ: 0.06,
        faces: { pz: true, py: true, px: false, nx: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 0.18,
        height: 1.54,
        depth: 0.24,
        offsetX: -1.06,
        offsetY: 0.04,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 0.18,
        height: 1.54,
        depth: 0.24,
        offsetX: 1.06,
        offsetY: 0.04,
        faces: { pz: true, nx: false, px: false, py: false, nz: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 2.34,
        height: 0.18,
        depth: 0.28,
        offsetY: 0.84,
        faces: { pz: true, ny: false, py: false, px: false, nx: false, nz: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 0.09,
        height: 1.48,
        depth: 0.08,
        offsetY: 0.04,
        faces: { pz: true, px: false, nx: false, py: false, nz: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 2.02,
        height: 0.09,
        depth: 0.08,
        offsetY: 0.06,
        faces: { pz: true, py: false, ny: false, px: false, nx: false, nz: false },
        uvScale: 1.0,
      }),
    ];

    registerWashableMesh(
      'kitchen:window_hearth',
      mergeWashableParts(parts),
      winGroup,
      {
        color: '#FBF3E2',
        map: textures.ceramicGlaze,
        roughness: 0.42,
      },
      0.95,
    );

    // Three cheerful terracotta herb pots on the sunny window sill (batched)!
    for (const [hx, hz] of [[-0.68, 0.08], [0.52, 0.08], [0.8, 0.05]]) {
      paintedDecorParts.push(
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.085, 0.062, 0.13, 12), [hx, 1.27, -3.44 + hz]),
          color: '#CC6B47',
        },
        {
          geometry: transformGeometry(new THREE.DodecahedronGeometry(0.095, 1), [hx, 1.39, -3.44 + hz], [0, 0, 0], [1.1, 0.9, 1.0]),
          color: '#70AA59',
        },
      );
    }
  }

  // -------------------------------------------------------------------------
  // 4. `kitchen:roast_machine` — SUNDAY ROAST 2.0 (HERO 128×128 COMEDY CENTERPIECE!)
  //    Hammered copper cauldron bolted to a cream retro breadmaker with 3 crooked
  //    brass antennae, pressure dials, blinking amber beacon & puffing chimney!
  // -------------------------------------------------------------------------
  let roastBeaconMat: THREE.MeshStandardMaterial;
  let roastBodyGroup: THREE.Group;
  const roastChimneyTop = new THREE.Vector3(-3.36, 1.98, -0.58);
  {
    roastBodyGroup = new THREE.Group();
    roastBodyGroup.position.set(-3.45, 0, -0.58);
    root.add(roastBodyGroup);

    // Stone hearth plinth pad beneath Sunday Roast 2.0 batched into paintedDecorParts!
    paintedDecorParts.push({
      geometry: transformGeometry(new THREE.CylinderGeometry(0.76, 0.82, 0.1, 20), [-3.45, 0.05, -0.58]),
      color: '#E7DCC8',
    });

    // Washable hero contraption geometry: ONLY exposed room-facing faces (+X/+Z breadmaker — top +Y sits directly under cauldron & uses clean copper lid!)
    const breadmakerParts = buildVisibleBoxParts({
      width: 0.96,
      height: 0.56,
      depth: 0.92,
      offsetY: 0.38,
      faces: { pz: true, px: true, nz: false, py: false, nx: false, ny: false },
      uvScale: 1.0,
      bottomAo: 0.14,
    });

    const cauldronProfile = [
      new THREE.Vector2(0.0, 0.64),
      new THREE.Vector2(0.36, 0.64),
      new THREE.Vector2(0.52, 0.84),
      new THREE.Vector2(0.54, 1.12),
      new THREE.Vector2(0.45, 1.38),
      new THREE.Vector2(0.49, 1.44),
      new THREE.Vector2(0.42, 1.54),
      new THREE.Vector2(0.24, 1.66),
      new THREE.Vector2(0.0, 1.7),
    ];
    // Outward-facing cauldron body ONLY (drops flat bottom cap resting on breadmaker & top cap under chimney!)
    const cauldronWashableProfile = [
      new THREE.Vector2(0.36, 0.64),
      new THREE.Vector2(0.52, 0.84),
      new THREE.Vector2(0.54, 1.12),
      new THREE.Vector2(0.45, 1.38),
      new THREE.Vector2(0.49, 1.44),
      new THREE.Vector2(0.42, 1.54),
      new THREE.Vector2(0.24, 1.66),
    ];
    // Phi in [0 .. PI] covers the entire +X kitchen-facing front hemisphere; back 180 deg against West wall stays clean copper!
    const cauldronGeo = applyWarmVertexAo(
      new THREE.LatheGeometry(cauldronWashableProfile, 20, 0, Math.PI),
      0.64,
      1.7,
      0.16,
    );

    // Open-ended chimney side sleeve (zero buried top/bottom discs inside cauldron!)
    const chimneyGeo = applyWarmVertexAo(
      new THREE.CylinderGeometry(0.11, 0.15, 0.44, 14, 1, true, 0, Math.PI),
      -0.22,
      0.22,
      0.12,
    );
    chimneyGeo.applyMatrix4(
      new THREE.Matrix4()
        .makeTranslation(0.1, 1.78, 0.0)
        .multiply(new THREE.Matrix4().makeRotationZ(-0.18)),
    );

    const roastGeo = mergeWashableParts([
      ...breadmakerParts,
      { geometry: cauldronGeo, areaWeight: 2.6 },
      { geometry: chimneyGeo, areaWeight: 0.45 },
    ]);

    registerWashableMesh(
      'kitchen:roast_machine',
      roastGeo,
      roastBodyGroup,
      {
        color: '#E08C58',
        map: textures.hammeredCopper,
        metalness: 0.72,
        roughness: 0.28,
      },
      1.15,
    );

    // Clean back shells (matching warm AO + #E08C58 copper to washable front so zero two-tone flank seam!), antennae & dial
    const backChimneyGeo = applyWarmVertexAo(
      new THREE.CylinderGeometry(0.11, 0.15, 0.44, 14, 1, false, Math.PI, Math.PI),
      -0.22,
      0.22,
      0.12,
    );
    backChimneyGeo.applyMatrix4(
      new THREE.Matrix4()
        .makeTranslation(0.1, 1.78, 0.0)
        .multiply(new THREE.Matrix4().makeRotationZ(-0.18)),
    );
    const roastTrimParts: ColoredGeoPart[] = [
      {
        geometry: applyWarmVertexAo(
          new THREE.LatheGeometry(cauldronProfile, 20, Math.PI, Math.PI),
          0.64,
          1.7,
          0.16,
        ),
        color: '#E08C58',
      },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.94, 0.54, 0.9), [-0.01, 0.37, -0.01]), color: '#E08C58' },
      { geometry: backChimneyGeo, color: '#E08C58' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.14, 0.024, 8, 18), [0.51, 1.08, 0.04], [0, Math.PI / 2, 0]), color: '#FFE4A8' },
      { geometry: transformGeometry(new THREE.CircleGeometry(0.125, 16), [0.515, 1.08, 0.04], [0, Math.PI / 2, 0]), color: '#FFF8EA' },
      { geometry: transformGeometry(new THREE.TorusGeometry(0.115, 0.02, 8, 16), [0.14, 1.98, 0], [Math.PI / 2, -0.18, 0]), color: '#FFE4A8' },
    ];
    for (const [ax, az, tiltX, tiltZ, h] of [
      [-0.22, 0.18, 0.24, 0.28, 0.42],
      [0.24, -0.18, -0.22, -0.32, 0.48],
      [-0.18, -0.24, -0.28, 0.2, 0.36],
    ]) {
      roastTrimParts.push(
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.012, 0.018, h, 8), [ax, 1.56 + h * 0.45, az], [tiltX, 0, tiltZ]),
          color: '#FFE4A8',
        },
        {
          geometry: transformGeometry(
            new THREE.SphereGeometry(0.042, 10, 8),
            [ax - Math.sin(tiltZ) * h * 0.5, 1.56 + h * 0.92, az + Math.sin(tiltX) * h * 0.5],
          ),
          color: '#FFE4A8',
        },
      );
    }
    const roastTrimMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(roastTrimParts)), copperMat);
    roastBodyGroup.add(roastTrimMesh);

    // Blinking amber "OPTIMISING GRAVY" status dome light
    roastBeaconMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FFBF47',
        map: textures.whitePixel,
        vertexColors: true,
        emissive: '#FF9E2C',
        emissiveIntensity: 0.9,
        roughness: 0.22,
      }),
    );
    const beacon = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.SphereGeometry(0.068, 12, 10))), roastBeaconMat);
    beacon.position.set(0.46, 0.56, 0.26);
    roastBodyGroup.add(beacon);
  }

  // -------------------------------------------------------------------------
  // 6. `kitchen:pantry_cupboards` — Sage Pantry Cupboards (South-West wall)
  // -------------------------------------------------------------------------
  {
    const pantryGroup = new THREE.Group();
    pantryGroup.position.set(-3.78, 0, 1.65);
    root.add(pantryGroup);

    const parts: WashableSubPart[] = [
      // Room-facing sage larder doors (+X) & visible south side (+Z); high top roof (y=2.32) stays clean oak!
      ...buildVisibleBoxParts({
        width: 0.96,
        height: 2.18,
        depth: 1.68,
        offsetY: 1.09,
        faces: { px: true, pz: true, nz: false, py: false, nx: false, ny: false },
        uvScale: 0.9,
      }),
      ...buildVisibleBoxParts({
        width: 1.06,
        height: 0.14,
        depth: 1.78,
        offsetY: 2.25,
        faces: { px: true, pz: true, nz: false, py: false, nx: false, ny: false },
        uvScale: 1.0,
        bottomAo: 0.05,
      }),
    ];
    // Clean solid roof cap & north side panel
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(1.06, 0.04, 1.78), [-3.78, 2.31, 1.65]), color: '#A77442' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.96, 2.18, 0.04), [-3.78, 1.09, 0.81]), color: '#7DA88B' },
    );

    registerWashableMesh(
      'kitchen:pantry_cupboards',
      mergeWashableParts(parts),
      pantryGroup,
      {
        color: '#8CB599',
        map: textures.sageWood,
        roughness: 0.7,
      },
      1.1,
    );

    // Pair of brass door pulls & recessed beadboard trim
    for (const dz of [-0.14, 0.14]) {
      pushTranslated(brassStaticGeos, new THREE.SphereGeometry(0.032, 10, 8), -3.27, 1.18, 1.65 + dz);
    }
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.03, 1.9, 0.03), -3.29, 1.09, 1.65);
  }

  // -------------------------------------------------------------------------
  // 3. `kitchen:tea_table` — Oak Kitchen Tea Table + Tea Tray with Her/His Mugs!
  // -------------------------------------------------------------------------
  const teaTray = createTeaTraySet(textures);
  {
    const tableGroup = new THREE.Group();
    tableGroup.position.set(2.22, 0, 0.45);
    root.add(tableGroup);

    const parts: WashableSubPart[] = [
      // Wide sunny honey-oak tabletop ONLY (100% unobstructed horizontal surface!
      // All thin 8.5 cm chair-blocked side rims & underside apron skirts stay clean oak so sweeping
      // the tabletop effortlessly reaches 85% Pip's Ping -> 96% Sparkle Snap!)
      ...buildVisibleBoxParts({
        width: 1.24,
        height: 0.085,
        depth: 0.96,
        offsetY: 0.74,
        faces: { py: true, pz: false, nz: false, px: false, nx: false, ny: false },
        uvScale: 1.15,
        bottomAo: 0.06,
      }),
    ];

    registerWashableMesh(
      'kitchen:tea_table',
      mergeWashableParts(parts),
      tableGroup,
      {
        color: '#E0B27A',
        map: textures.butcherBlock,
        roughness: 0.62,
      },
      0.85,
    );

    // Clean solid oak tabletop edge trim, apron skirt, turned legs & tucked spindle chairs batched into 1 mesh!
    const tableTimberParts: ColoredGeoPart[] = [
      { geometry: transformGeometry(new THREE.BoxGeometry(1.24, 0.082, 0.96), [0, 0.738, 0]), color: '#C28A4E' },
      { geometry: transformGeometry(new THREE.BoxGeometry(1.06, 0.12, 0.78), [0, 0.64, 0]), color: '#A77442' },
    ];
    for (const [lx, lz] of [[-0.48, -0.34], [0.48, -0.34], [-0.48, 0.34], [0.48, 0.34]]) {
      tableTimberParts.push({
        geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.046, 0.72, 12), [lx, 0.36, lz]),
        color: '#A77442',
      });
    }
    for (const [cz, dir] of [[-0.62, -1], [0.62, 1]] as const) {
      tableTimberParts.push(
        { geometry: transformGeometry(new THREE.BoxGeometry(0.44, 0.055, 0.42), [0, 0.44, cz]), color: '#A77442' },
        { geometry: transformGeometry(new THREE.BoxGeometry(0.44, 0.42, 0.05), [0, 0.68, cz + dir * 0.18]), color: '#7DA88B' },
      );
      for (const [cx, czLeg] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) {
        tableTimberParts.push({
          geometry: transformGeometry(new THREE.CylinderGeometry(0.022, 0.026, 0.44, 8), [cx, 0.22, cz + czLeg]),
          color: '#A77442',
        });
      }
    }
    const tableWoodMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(tableTimberParts)), paintedDecorMat);
    tableWoodMesh.castShadow = true;
    tableWoodMesh.receiveShadow = true;
    tableGroup.add(tableWoodMesh);

    // Cosy red-checked table runner strip along center
    const runnerMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: textures.checkeredTeaTowel,
        vertexColors: true,
        roughness: 0.88,
      }),
    );
    const runner = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.BoxGeometry(0.36, 0.008, 0.97))), runnerMat);
    runner.position.set(0, 0.786, 0);
    tableGroup.add(runner);

    // Place the wooden Tea Tray with Her Mint-Green Bee Mug & His Striped Tin Tankard right on top!
    teaTray.root.position.set(0, 0.788, 0);
    // Rotate slightly so both mugs face warmly toward kitchen center (-X/+Z)!
    teaTray.root.rotation.y = -0.35;
    tableGroup.add(teaTray.root);
  }

  // -------------------------------------------------------------------------
  // 10. `kitchen:dutch_door` — Sage Dutch Garden Door (East Wall)
  // -------------------------------------------------------------------------
  {
    const doorGroup = new THREE.Group();
    doorGroup.position.set(4.32, 0, -1.05);
    root.add(doorGroup);

    const parts: WashableSubPart[] = [
      // All room-facing (-X) Dutch door panels, stiles, top rail & mullions (100% flat & reachable!)
      ...buildVisibleBoxParts({
        width: 0.12,
        height: 1.12,
        depth: 1.24,
        offsetY: 0.56,
        faces: { nx: true, py: false, pz: false, nz: false, px: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 0.12,
        height: 1.18,
        depth: 0.24,
        offsetY: 1.74,
        offsetZ: -0.5,
        faces: { nx: true, pz: false, py: false, nz: false, px: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 0.12,
        height: 1.18,
        depth: 0.24,
        offsetY: 1.74,
        offsetZ: 0.5,
        faces: { nx: true, nz: false, py: false, pz: false, px: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 0.12,
        height: 0.24,
        depth: 0.78,
        offsetY: 2.21,
        faces: { nx: true, ny: false, py: false, pz: false, nz: false, px: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 0.08,
        height: 0.94,
        depth: 0.07,
        offsetY: 1.64,
        faces: { nx: true, pz: false, nz: false, py: false, px: false, ny: false },
        uvScale: 1.0,
      }),
      ...buildVisibleBoxParts({
        width: 0.08,
        height: 0.07,
        depth: 0.78,
        offsetY: 1.64,
        faces: { nx: true, py: false, ny: false, pz: false, nz: false, px: false },
        uvScale: 1.0,
      }),
    ];

    registerWashableMesh(
      'kitchen:dutch_door',
      mergeWashableParts(parts),
      doorGroup,
      {
        color: '#88B496',
        map: textures.sageWood,
        roughness: 0.68,
      },
      1.05,
    );

    // Brass Dutch door latch, oak door frame surround, and cozy welcome mat
    pushTranslated(brassStaticGeos, new THREE.SphereGeometry(0.036, 10, 8), 4.21, 1.04, -0.62);
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.18, 2.42, 0.12), 4.3, 1.21, -1.72);
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.18, 2.42, 0.12), 4.3, 1.21, -0.38);
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.2, 0.14, 1.48), 4.3, 2.44, -1.05);
  }

  // -------------------------------------------------------------------------
  // 11. Kitchen Trophy Tea-Shelf (East Wall between Dutch Door & Workbench!)
  //     Displays every Porcelain Curio Teacup washed clean across the island
  //     as a single batched mesh (0 draw calls when empty, 1 draw call for all 12!).
  // -------------------------------------------------------------------------
  const curioShelfGroup = new THREE.Group();
  root.add(curioShelfGroup);
  let curioShelfMesh: THREE.Mesh | null = null;
  let lastCurioKey = '';
  {
    // Three charming sage-and-oak display ledges batched into static kitchen decor (holds up to 12 Curio Teacups!)
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.22, 0.055, 1.18), 4.22, 1.44, 0.42);
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.22, 0.055, 1.18), 4.22, 1.82, 0.42);
    pushTranslated(oakStaticGeos, new THREE.BoxGeometry(0.22, 0.055, 1.18), 4.22, 2.2, 0.42);
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(0.05, 1.04, 1.24), [4.31, 1.86, 0.42]), color: '#8CB59A' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.18, 0.12, 0.05), [4.23, 1.37, -0.06]), color: '#A77442' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.18, 0.12, 0.05), [4.23, 1.37, 0.9]), color: '#A77442' },
    );
  }

  const curioSlotSpecs: ReadonlyArray<{
    readonly id: string;
    readonly y: number;
    readonly z: number;
    readonly cupHex: string;
    readonly trimHex: string;
    readonly saucerHex: string;
  }> = [
    // Shelf 1 (Lower): Region 1 Sunmallow Orchard + Region 4 Curio #10 (4 cups neatly spaced along z in [-0.04 .. 0.86])
    { id: 'curio:orchard_blossom', y: 1.47, z: -0.02, cupHex: '#F9C9D4', trimHex: '#F4CE65', saucerHex: '#FFF6E8' },
    { id: 'curio:orchard_honeycomb', y: 1.47, z: 0.27, cupHex: '#FCE39C', trimHex: '#E09A3E', saucerHex: '#FFF9EC' },
    { id: 'curio:orchard_lavender', y: 1.47, z: 0.56, cupHex: '#D5C3F0', trimHex: '#8FC8AE', saucerHex: '#F8F4FF' },
    { id: 'curio:peak_heather', y: 1.47, z: 0.85, cupHex: '#DFB6E8', trimHex: '#F4C954', saucerHex: '#FAF4FF' },
    // Shelf 2 (Middle): Region 2 Pebblecove Harbour + Region 4 Curio #11
    { id: 'curio:harbour_seashell', y: 1.85, z: -0.02, cupHex: '#9CE0EC', trimHex: '#FFF3C4', saucerHex: '#F2FCFE' },
    { id: 'curio:harbour_beacon', y: 1.85, z: 0.27, cupHex: '#F48C78', trimHex: '#F5CA4C', saucerHex: '#FFF6EC' },
    { id: 'curio:harbour_coral', y: 1.85, z: 0.56, cupHex: '#F8B6A8', trimHex: '#7FD6C8', saucerHex: '#FFF5F2' },
    { id: 'curio:peak_cloud', y: 1.85, z: 0.85, cupHex: '#EAF6FF', trimHex: '#F2C75C', saucerHex: '#FFFFFF' },
    // Shelf 3 (Upper): Region 3 Mossglass Greenhouse + Region 4 Curio #12 (all 12 Curios!)
    { id: 'curio:greenhouse_fern', y: 2.23, z: -0.02, cupHex: '#A6DFB4', trimHex: '#F2C95A', saucerHex: '#F2FBF4' },
    { id: 'curio:greenhouse_lantern', y: 2.23, z: 0.27, cupHex: '#FBE498', trimHex: '#E8924C', saucerHex: '#FFF9EB' },
    { id: 'curio:greenhouse_birch', y: 2.23, z: 0.56, cupHex: '#EDE6D4', trimHex: '#7CB87C', saucerHex: '#FAF7F0' },
    { id: 'curio:peak_prism', y: 2.23, z: 0.85, cupHex: '#F5D6FF', trimHex: '#FFE066', saucerHex: '#FFF8FE' },
  ];

  // Heartfelt Ending Kitchen props (attached ONLY when endingCompleted === true -> 0 draws before Ending, 1 batched draw after!)
  // 1. Blooming terracotta daisy plant pot resting peacefully atop unplugged Sunday Roast 2.0 (-3.32, 2.02, -0.58)
  // 2. Plain cast-iron pot of Bram's Honest Leek & Potato Soup + crusty bread on the stove (-2.2, 0.94, -2.92)!
  const endingPropsMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        // Terracotta plant pot + lush leafy fern + cheerful white-and-gold daisy atop Sunday Roast 2.0!
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.18, 0.13, 0.22, 12), [-3.35, 2.08, -0.58]), color: '#CC6B47' },
        { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.18, 1), [-3.35, 2.28, -0.58], [0, 0, 0], [1.15, 0.85, 1.15]), color: '#6EB25C' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.09, 0.09, 0.025, 10), [-3.35, 2.46, -0.58]), color: '#FFFDF5' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.045, 8, 6), [-3.35, 2.48, -0.58]), color: '#F7C948' },
        // Plain cast-iron pot of Bram's Honest Leek & Potato Soup (ZERO wires, ZERO antennae!) on stove hob
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.22, 0.2, 0.2, 14), [-2.18, 1.02, -2.86]), color: '#383434' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 14), [-2.18, 1.11, -2.86]), color: '#F2E5B4' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.06, 0.015, 6, 10), [-2.41, 1.06, -2.86], [0, Math.PI / 2, 0]), color: '#383434' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.06, 0.015, 6, 10), [-1.95, 1.06, -2.86], [0, Math.PI / 2, 0]), color: '#383434' },
        // Warm golden loaf of crusty farmhouse bread on oak board beside the hob!
        { geometry: transformGeometry(new THREE.SphereGeometry(0.15, 10, 8), [-1.62, 0.99, -2.84], [0, 0, 0], [1.35, 0.72, 0.95]), color: '#D48C48' },
      ]),
    ),
    paintedDecorMat,
  );
  let endingCompleted = false;

  const rebuildCurioShelfMesh = (foundIds: readonly string[]): void => {
    const key = [...foundIds].sort().join(',');
    if (key === lastCurioKey) return;
    lastCurioKey = key;

    if (curioShelfMesh) {
      curioShelfGroup.remove(curioShelfMesh);
      curioShelfMesh.geometry.dispose();
      curioShelfMesh = null;
    }
    if (foundIds.length === 0) return;

    const foundSet = new Set(foundIds);
    const parts: ColoredGeoPart[] = [];
    const pushCup = (y: number, z: number, cupHex: string, trimHex: string, saucerHex: string): void => {
      parts.push(
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.115, 0.085, 0.02, 12), [4.19, y + 0.01, z]), color: saucerHex },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.082, 0.052, 0.095, 12), [4.19, y + 0.065, z]), color: cupHex },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.08, 0.008, 6, 12), [4.19, y + 0.112, z], [Math.PI / 2, 0, 0]), color: trimHex },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.036, 0.009, 6, 8), [4.19, y + 0.068, z + 0.086], [0, Math.PI / 2, 0]), color: trimHex },
      );
    };

    const knownIds = new Set<string>();
    for (const def of curioSlotSpecs) {
      knownIds.add(def.id);
      if (foundSet.has(def.id)) {
        pushCup(def.y, def.z, def.cupHex, def.trimHex, def.saucerHex);
      }
    }
    // Upper-shelf slots ready for future Regions 2–4 curio teacups!
    let extraIdx = 0;
    for (const id of foundSet) {
      if (knownIds.has(id) || extraIdx >= 3) continue;
      const hex = extraIdx === 0 ? '#9ED8E8' : extraIdx === 1 ? '#AEE2BE' : '#F7D29C';
      pushCup(1.85, 0.04 + extraIdx * 0.38, hex, '#F2C75C', '#FFF6E8');
      extraIdx += 1;
    }

    if (parts.length > 0) {
      curioShelfMesh = new THREE.Mesh(mergeColoredGeometries(parts), paintedDecorMat);
      curioShelfGroup.add(curioShelfMesh);
    }
  };

  // -------------------------------------------------------------------------
  // 12. `kitchen:workbench_nook` — Bram's Tinkering Bench (South-East Nook)
  // -------------------------------------------------------------------------
  {
    const benchGroup = new THREE.Group();
    benchGroup.position.set(3.74, 0, 2.1);
    root.add(benchGroup);

    const parts: WashableSubPart[] = [
      // Room-facing oak benchtop, front shelf & pegboard (100% unobstructed & reachable!)
      ...buildVisibleBoxParts({
        width: 1.06,
        height: 0.12,
        depth: 1.72,
        offsetY: 0.86,
        faces: { nx: true, py: true, pz: false, nz: false, px: false, ny: false },
        uvScale: 1.05,
        bottomAo: 0.08,
      }),
      ...buildVisibleBoxParts({
        width: 0.94,
        height: 0.78,
        depth: 1.56,
        offsetY: 0.41,
        faces: { nx: true, pz: false, nz: false, py: false, px: false, ny: false },
        uvScale: 0.95,
      }),
      ...buildVisibleBoxParts({
        width: 0.08,
        height: 0.82,
        depth: 1.66,
        offsetX: 0.48,
        offsetY: 1.38,
        faces: { nx: true, py: false, pz: false, nz: false, px: false, ny: false },
        uvScale: 1.0,
        bottomAo: 0.08,
      }),
    ];
    // Clean solid end cheeks
    paintedDecorParts.push(
      { geometry: transformGeometry(new THREE.BoxGeometry(0.98, 0.9, 0.04), [3.74, 0.45, 1.28]), color: '#BA834B' },
      { geometry: transformGeometry(new THREE.BoxGeometry(0.98, 0.9, 0.04), [3.74, 0.45, 2.92]), color: '#BA834B' },
    );

    registerWashableMesh(
      'kitchen:workbench_nook',
      mergeWashableParts(parts),
      benchGroup,
      {
        color: '#D7A36A',
        map: textures.butcherBlock,
        roughness: 0.7,
      },
      0.95,
    );

    // Tinkering props foreshadowing Stage 2 batched into shared brass/copper/decor pools!
    for (const [gy, gz, r] of [[1.48, -0.35, 0.11], [1.34, -0.14, 0.08], [1.52, 0.25, 0.095]]) {
      pushTranslated(brassStaticGeos, new THREE.TorusGeometry(r, 0.022, 8, 12), 4.16, gy, 2.1 + gz, 0, Math.PI / 2, 0);
    }
    paintedDecorParts.push({
      geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.036, 0.42, 12), [3.64, 0.955, 2.45], [Math.PI / 2, 0, 0.24]),
      color: '#4B7FA3',
    });
    pushTranslated(copperStaticGeos, new THREE.TorusGeometry(0.11, 0.02, 8, 18), 3.79, 0.94, 1.74, Math.PI / 2, 0, 0);
  }

  // -------------------------------------------------------------------------
  // 11. `kitchen:floor_tiles` — HERO 128×128 Terracotta Kitchen Floor
  //     Cleanly spans the open central kitchen X in [-2.68, 1.48], Z in [-2.38, 2.38]
  //     with ZERO furniture blocking a single pixel!
  // -------------------------------------------------------------------------
  {
    const floorGroup = new THREE.Group();
    floorGroup.position.set(-0.6, 0.002, 0.0);
    root.add(floorGroup);

    const floorW = 4.16;
    const floorD = 4.76;
    const floorGeo = new THREE.PlaneGeometry(floorW, floorD, 1, 1);
    floorGeo.rotateX(-Math.PI / 2);

    // Keep uv1 in [0..1]x[0..1] for the 128x128 grime mask, scale uv0 for world terracotta tile size
    const uv0 = floorGeo.getAttribute('uv');
    floorGeo.setAttribute('uv1', uv0.clone());
    for (let i = 0; i < uv0.count; i += 1) {
      uv0.setXY(i, uv0.getX(i) * (floorW / 2.2), uv0.getY(i) * (floorD / 2.2));
    }

    registerWashableMesh(
      'kitchen:floor_tiles',
      floorGeo,
      floorGroup,
      {
        color: '#F6E8DB',
        map: textures.terracottaFloor,
        bumpMap: textures.terracottaBump,
        bumpScale: 0.014,
        roughness: 0.68,
        vertexColors: false,
        organicBorder: true,
      },
      1.6,
    );
  }

  // Merge batched static architectural accents into 5 lean draw calls!
  if (oakStaticGeos.length > 0) {
    const m = new THREE.Mesh(trackGeo(mergeStaticGeometries(oakStaticGeos)), oakBeamMat);
    m.castShadow = true;
    m.receiveShadow = true;
    shellGroup.add(m);
  }
  if (brassStaticGeos.length > 0) {
    const m = new THREE.Mesh(trackGeo(mergeStaticGeometries(brassStaticGeos)), brassMat);
    shellGroup.add(m);
  }
  if (ironStaticGeos.length > 0) {
    const m = new THREE.Mesh(trackGeo(mergeStaticGeometries(ironStaticGeos)), castIronMat);
    shellGroup.add(m);
  }
  if (copperStaticGeos.length > 0) {
    const m = new THREE.Mesh(trackGeo(mergeStaticGeometries(copperStaticGeos)), copperMat);
    shellGroup.add(m);
  }
  if (paintedDecorParts.length > 0) {
    const m = new THREE.Mesh(trackGeo(mergeColoredGeometries(paintedDecorParts)), paintedDecorMat);
    m.receiveShadow = true;
    shellGroup.add(m);
  }

  // -------------------------------------------------------------------------
  // Collision Bounds & Smooth Furniture Obstacles (walkable floor clearance!)
  // -------------------------------------------------------------------------
  const roomBounds = { minX: -4.05, maxX: 4.05, minZ: -3.2, maxZ: 3.15 };

  const obstacles: KitchenObstacleBox[] = [
    // North counters + stove + sink row
    { id: 'north_counter_row', minX: -3.45, maxX: 3.45, minZ: -3.6, maxZ: -2.42 },
    // Sunday Roast 2.0 on west hearth pad
    { id: 'roast_machine', minX: -4.3, maxX: -2.72, minZ: -1.32, maxZ: 0.16 },
    // Sage Pantry Cupboards south-west
    { id: 'pantry_cupboards', minX: -4.4, maxX: -3.24, minZ: 0.78, maxZ: 2.52 },
    // Oak Kitchen Tea Table (with generous walk-around clearance on all sides)
    { id: 'tea_table', minX: 1.56, maxX: 2.88, minZ: -0.15, maxZ: 1.05 },
    // Bram standing beside the tea table
    { id: 'bram_stand', minX: 2.82, maxX: 3.42, minZ: -0.15, maxZ: 0.55 },
    // Bram's Tinkering Bench south-east
    { id: 'workbench_nook', minX: 3.16, maxX: 4.35, minZ: 1.2, maxZ: 3.0 },
  ];

  // Key interactive Points of Interest
  const bramAnchor = new THREE.Vector3(3.12, 0, 0.22);
  const bramYaw = -Math.PI * 0.58; // Faces warmly toward Maren & Tea Table
  const marenSpawn = new THREE.Vector3(0.0, 0, 1.8);
  const marenSpawnYaw = Math.PI; // Faces straight North toward the Belfast Ceramic Sink!

  const pois: KitchenPoi[] = [
    {
      kind: 'tea_table',
      label: `Swap Tea Mugs (${PERSONAL_DETAILS.herCup.shortLabel})`,
      position: new THREE.Vector3(2.22, 0.85, 0.45),
      radius: 1.85,
    },
    {
      kind: 'bram',
      label: 'Chat with Bram',
      position: bramAnchor.clone(),
      radius: 1.55,
    },
    {
      kind: 'disaster_plaque',
      label: PERSONAL_DETAILS.infamousDisaster.name,
      position: new THREE.Vector3(2.45, 1.75, -2.55),
      radius: 1.45,
    },
    {
      kind: 'roast_machine',
      label: 'Inspect Sunday Roast 2.0',
      position: new THREE.Vector3(-3.1, 1.0, -0.58),
      radius: 1.5,
    },
    {
      kind: 'dutch_door_exit',
      label: 'Step Outside to Farmstead Yard',
      position: new THREE.Vector3(3.82, 1.0, -1.05),
      radius: 1.65,
    },
    {
      kind: 'stove_meals',
      label: "Bram's Terrible Meals",
      position: new THREE.Vector3(-2.2, 1.0, -2.0),
      radius: 1.55,
    },
    {
      kind: 'workbench',
      label: "Bram's Tinkering Bench",
      position: new THREE.Vector3(3.35, 0.9, 2.1),
      radius: 1.45,
    },
  ];

  let elapsed = 0;

  return {
    root,
    surfaces,
    washableMeshes,
    obstacles,
    roomBounds,
    pois,
    teaTray,
    bramAnchor,
    bramYaw,
    marenSpawn,
    marenSpawnYaw,
    roastChimneyTop,
    syncCurioTeacups(foundIds: readonly string[]): void {
      rebuildCurioShelfMesh(foundIds);
    },
    setEndingCompleted(completed: boolean): void {
      endingCompleted = completed;
      if (completed) {
        if (!endingPropsMesh.parent) root.add(endingPropsMesh);
      } else if (endingPropsMesh.parent) {
        root.remove(endingPropsMesh);
      }
    },
    triggerSurfaceBounce(surfaceId: string): void {
      const entry = surfaces.get(surfaceId);
      if (entry && surfaceId !== 'kitchen:floor_tiles') {
        entry.bounceTimer = 0.65;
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

      // Update washable material wetness drying & celebratory prop spring-bounce
      for (const entry of surfaces.values()) {
        entry.handle.update(dt);
        if (entry.bounceTimer > 0) {
          entry.bounceTimer = Math.max(0, entry.bounceTimer - dt);
          const p = 1 - entry.bounceTimer / 0.65;
          const amp = reducedMotion ? 0.025 : 0.095;
          const spring = Math.sin(p * Math.PI * 2) * (1 - p) * amp;
          entry.propGroup.position.y = entry.baseY + Math.max(0, spring);
          const scalePulse = 1 + Math.sin(p * Math.PI) * (reducedMotion ? 0.015 : 0.045);
          entry.propGroup.scale.set(scalePulse, scalePulse, scalePulse);
          if (entry.bounceTimer <= 0) {
            entry.propGroup.position.y = entry.baseY;
            entry.propGroup.scale.set(1, 1, 1);
          }
        }
      }

      // Sunday Roast 2.0 comical sputter-jiggle & blinking beacon (unplugged & totally peaceful after Ending!)
      const roastEntry = surfaces.get('kitchen:roast_machine');
      const roastClean = endingCompleted || (roastEntry ? roastEntry.handle.getCleanRatio() >= 0.96 : false);
      roastBeaconMat.emissiveIntensity = endingCompleted
        ? 0.04
        : roastClean
          ? 0.25
          : 0.75 + 0.55 * Math.sin(elapsed * 7.5);
      if (roastEntry && roastEntry.bounceTimer <= 0) {
        const jiggle = roastClean || reducedMotion ? 0 : Math.sin(elapsed * 16) * 0.008;
        roastBodyGroup.rotation.z = jiggle;
      }

      teaTray.update(dt, reducedMotion);
    },
    dispose(): void {
      for (const entry of surfaces.values()) {
        entry.handle.dispose();
      }
      surfaces.clear();
      if (curioShelfMesh) {
        curioShelfMesh.geometry.dispose();
        curioShelfMesh = null;
      }
      teaTray.dispose();
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
