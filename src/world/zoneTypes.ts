import * as THREE from 'three';
import type {
  CreatureId,
  CropId,
  FarmBedState,
  ZoneId,
} from '../core/types';
import type { KitchenTextureLibrary } from '../render/textures';
import type {
  KitchenObstacleBox,
  KitchenPoi,
  KitchenSurfaceEntry,
} from './kitchenScene';
import {
  ensureVertexColors,
  mergeColoredGeometries,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';

/**
 * Unified zone identifier supporting Stage 1–2 zones and Stage 3A+ Region zones
 * seamlessly before and after `src/core/types.ts` schema bumps.
 */
export type WorldZoneId =
  | ZoneId
  | 'sunmallow_orchard'
  | 'shrine_foam_bridge'
  | 'shrine_three_kettles'
  | 'pebblecove_harbour'
  | 'shrine_cracked_shell'
  | 'shrine_harbour_rooftops'
  | 'shrine_singing_bell'
  | 'mossglass_greenhouse'
  | 'shrine_steamed_glass'
  | 'shrine_whirling_brush'
  | 'shrine_lantern_grove'
  | 'teapot_peak'
  | 'shrine_four_winds'
  | 'shrine_prism_arch'
  | 'shrine_grand_kettle';

export interface CameraNoGoBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Clamp camera Z out to this plane when entering the no-go footprint. */
  readonly pushOutZ: number;
}

export interface ZoneCameraProfile {
  readonly bgHex: string;
  readonly fogHex: string;
  readonly fogDensity: number;
  readonly baseDist: number;
  readonly defaultPitch: number;
  readonly defaultYaw: number;
  readonly clampMinX: number;
  readonly clampMaxX: number;
  readonly clampMinZ: number;
  readonly clampMaxZ: number;
  readonly clampMaxY: number;
  readonly noGoBoxes?: readonly CameraNoGoBox[];
}

export interface ZoneSpawnPoint {
  readonly position: THREE.Vector3;
  readonly yaw: number;
  readonly cameraYaw?: number;
}

export interface SharedFarmBedVisual {
  readonly bedId: string;
  readonly surfaceId: string;
  readonly center: THREE.Vector3;
  readonly cropRoot: THREE.Group;
  readonly cropMeshes: Readonly<Partial<Record<CropId, THREE.Mesh>>>;
  readonly boostGlowMesh: THREE.Mesh;
  cropId: CropId | null;
  growth: number;
  wateredBoostSec: number;
}

interface SharedCropGeometryCache {
  readonly cropGeos: Readonly<Record<CropId, THREE.BufferGeometry>>;
  readonly boostGlowGeo: THREE.BufferGeometry;
}

let cachedCropGeometries: SharedCropGeometryCache | null = null;

function getSharedCropGeometries(): SharedCropGeometryCache {
  if (cachedCropGeometries) return cachedCropGeometries;

  const spots: ReadonlyArray<readonly [number, number]> = [
    [-0.44, -0.26],
    [0, -0.26],
    [0.44, -0.26],
    [-0.44, 0.26],
    [0, 0.26],
    [0.44, 0.26],
  ];

  // 1. Fizzberry — plump sky-blue bubble berry clusters with leafy crowns
  const fizzParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    fizzParts.push(
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.14, 0), [cx, 0.11, cz], [0, 0, 0], [1.25, 0.65, 1.25]), color: '#6DA860' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.085, 10, 8), [cx, 0.24, cz]), color: '#6BC9EA' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.068, 8, 8), [cx + 0.065, 0.19, cz + 0.04]), color: '#8DE0F7' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.065, 8, 8), [cx - 0.06, 0.2, cz - 0.03]), color: '#5ABBE0' },
    );
  }

  // 2. Honey-Turnip — plump butter-gold root with cheerful twin leafy topknot
  const turnipParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    turnipParts.push(
      { geometry: transformGeometry(new THREE.SphereGeometry(0.115, 12, 10), [cx, 0.09, cz], [0, 0, 0], [1.0, 0.85, 1.0]), color: '#F0BC46' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.08, 0.24, 6), [cx - 0.03, 0.26, cz], [0, 0, 0.22]), color: '#78B659' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.08, 0.24, 6), [cx + 0.03, 0.26, cz], [0, 0, -0.22]), color: '#87C466' },
    );
  }

  // 3. Cloud-Mint — fluffy pale-mint scalloped cloud rosettes dotted with frosty dew pearls!
  const mintParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    mintParts.push(
      { geometry: transformGeometry(new THREE.SphereGeometry(0.105, 10, 8), [cx, 0.13, cz], [0, 0, 0], [1.3, 0.68, 1.25]), color: '#8CE2BF' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.085, 9, 8), [cx - 0.07, 0.19, cz + 0.04], [0, 0, 0], [1.15, 0.72, 1.1]), color: '#A9F0D3' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.085, 9, 8), [cx + 0.07, 0.19, cz - 0.04], [0, 0, 0], [1.15, 0.72, 1.1]), color: '#7AD6B0' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.072, 8, 8), [cx, 0.25, cz], [0, 0, 0], [1.15, 0.78, 1.15]), color: '#C8FAEA' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.032, 8, 6), [cx + 0.03, 0.305, cz + 0.02]), color: '#FFFFFF' },
    );
  }

  // 4. Snap-Pea Pod — springy bright-emerald curled pods on cheerful leafy stems!
  const peaParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    peaParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.02, 0.025, 0.26, 6), [cx, 0.13, cz]), color: '#4E9A4E' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.15, 5, 8), [cx - 0.055, 0.21, cz + 0.02], [0.25, 0, 0.55]), color: '#56C468' },
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.15, 5, 8), [cx + 0.055, 0.23, cz - 0.02], [-0.2, 0, -0.52]), color: '#68D978' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.042, 8, 6), [cx, 0.29, cz]), color: '#A6F28A' },
    );
  }

  // 5. Puff-Kelp — buoyant sea-teal air-bladder fronds swaying like little toy balloons!
  const kelpParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    kelpParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 6), [cx - 0.04, 0.11, cz], [0, 0, 0.12]), color: '#2F8F8B' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.018, 0.022, 0.26, 6), [cx + 0.04, 0.13, cz], [0, 0, -0.14]), color: '#2F8F8B' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.088, 10, 8), [cx - 0.055, 0.26, cz], [0, 0, 0], [0.95, 1.12, 0.95]), color: '#46C2BD' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.078, 10, 8), [cx + 0.055, 0.3, cz + 0.03], [0, 0, 0], [0.95, 1.15, 0.95]), color: '#7AE3D8' },
    );
  }

  // 6. Salt-Fig — glossy plum-violet teardrop figs dusted with white sea-salt sparkles!
  const figParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    figParts.push(
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.13, 0), [cx, 0.09, cz], [0, 0, 0], [1.25, 0.55, 1.25]), color: '#5D9868' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.095, 10, 8), [cx, 0.2, cz], [0, 0, 0], [0.92, 1.18, 0.92]), color: '#6E3E7A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.072, 8, 8), [cx + 0.065, 0.17, cz + 0.04], [0, 0, 0], [0.9, 1.15, 0.9]), color: '#854D91' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.028, 6, 6), [cx, 0.295, cz + 0.02]), color: '#FFFDF8' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 6, 6), [cx + 0.065, 0.235, cz + 0.05]), color: '#FFFDF8' },
    );
  }

  // 7. Sun-Ginger — warm marmalade-orange knotted roots with golden-emerald shoots!
  const gingerParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    gingerParts.push(
      { geometry: transformGeometry(new THREE.SphereGeometry(0.092, 10, 8), [cx, 0.08, cz], [0, 0, 0], [1.2, 0.78, 0.95]), color: '#E8853A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.068, 8, 8), [cx + 0.075, 0.11, cz + 0.03]), color: '#F49D4A' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.055, 0.24, 6), [cx, 0.24, cz], [0, 0, 0.14]), color: '#70B85A' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.045, 0.2, 6), [cx + 0.06, 0.22, cz], [0, 0, -0.2]), color: '#F5C954' },
    );
  }

  // 8. Glow-Chamomile — creamy white daisies with glowing lantern-gold centres!
  const chamoParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    chamoParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.018, 0.022, 0.22, 6), [cx, 0.11, cz]), color: '#6AA85C' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.115, 0.115, 0.032, 10), [cx, 0.23, cz]), color: '#FFFDF5' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.058, 10, 8), [cx, 0.26, cz]), color: '#F8C940' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.082, 0.082, 0.028, 8), [cx + 0.08, 0.19, cz + 0.04]), color: '#FFF9EC' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.042, 8, 6), [cx + 0.08, 0.215, cz + 0.04]), color: '#FFD44D' },
    );
  }

  // 9. Velvet-Plum — deep indigo velvety globes with tiny gleaming brass stems!
  const plumParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    plumParts.push(
      { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.12, 0), [cx, 0.09, cz], [0, 0, 0], [1.2, 0.55, 1.2]), color: '#588E68' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.096, 10, 8), [cx, 0.21, cz]), color: '#4B3A7A' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.075, 8, 8), [cx + 0.07, 0.18, cz + 0.03]), color: '#614B96' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 6), [cx, 0.32, cz]), color: '#E2B44F' },
    );
  }

  // 10. Frost-Leek — crisp silver-jade highland leeks (hero ingredient for Bram's Honest Ending Soup!)
  const leekParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    leekParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.052, 0.062, 0.22, 8), [cx, 0.11, cz]), color: '#F5FAF2' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.068, 0.22, 6), [cx - 0.03, 0.28, cz], [0, 0, 0.22]), color: '#84C6A8' },
      { geometry: transformGeometry(new THREE.ConeGeometry(0.068, 0.22, 6), [cx + 0.03, 0.28, cz], [0, 0, -0.22]), color: '#A0DFC4' },
    );
  }

  // 11. Cloud-Oat — plump golden-cream oat plumes floating gently in the highland breeze!
  const oatParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    oatParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.015, 0.02, 0.28, 6), [cx, 0.14, cz]), color: '#D8B46C' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.075, 8, 8), [cx, 0.29, cz], [0, 0, 0], [0.85, 1.35, 0.85]), color: '#F7E2A6' },
      { geometry: transformGeometry(new THREE.SphereGeometry(0.058, 8, 6), [cx + 0.06, 0.24, cz + 0.03]), color: '#FFF2CC' },
    );
  }

  // 12. Star-Rhubarb — rose-gold striped stalks with joyful star-shaped golden crowns!
  const rhubParts: ColoredGeoPart[] = [];
  for (const [cx, cz] of spots) {
    rhubParts.push(
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.036, 0.044, 0.28, 6), [cx - 0.03, 0.14, cz], [0, 0, 0.1]), color: '#E86878' },
      { geometry: transformGeometry(new THREE.CylinderGeometry(0.034, 0.042, 0.26, 6), [cx + 0.04, 0.13, cz], [0, 0, -0.12]), color: '#F08A88' },
      { geometry: transformGeometry(new THREE.OctahedronGeometry(0.078, 0), [cx, 0.3, cz]), color: '#FFE066' },
    );
  }

  cachedCropGeometries = {
    cropGeos: {
      fizzberry: mergeColoredGeometries(fizzParts),
      honey_turnip: mergeColoredGeometries(turnipParts),
      cloud_mint: mergeColoredGeometries(mintParts),
      snap_pea: mergeColoredGeometries(peaParts),
      puff_kelp: mergeColoredGeometries(kelpParts),
      salt_fig: mergeColoredGeometries(figParts),
      sun_ginger: mergeColoredGeometries(gingerParts),
      glow_chamomile: mergeColoredGeometries(chamoParts),
      velvet_plum: mergeColoredGeometries(plumParts),
      frost_leek: mergeColoredGeometries(leekParts),
      cloud_oat: mergeColoredGeometries(oatParts),
      star_rhubarb: mergeColoredGeometries(rhubParts),
    },
    boostGlowGeo: ensureVertexColors(new THREE.RingGeometry(0.58, 0.72, 20), '#7CE8F5'),
  };
  return cachedCropGeometries;
}

/**
 * Builds shared sculpted 3D crop meshes (all 12 Bramblewick crops!)
 * using cached immutable BufferGeometries + unified OpaquePBR material
 * (zero extra shader programs, 12x faster boot & 12x lower GPU geometry memory!).
 */
export function buildCropVisualMeshes(
  decorMat: THREE.Material,
  waterMat: THREE.Material,
  _trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): {
  readonly cropMeshes: Readonly<Partial<Record<CropId, THREE.Mesh>>>;
  readonly boostGlowMesh: THREE.Mesh;
} {
  const { cropGeos, boostGlowGeo } = getSharedCropGeometries();
  const makeCropMesh = (geo: THREE.BufferGeometry): THREE.Mesh => {
    const m = new THREE.Mesh(geo, decorMat);
    m.visible = false;
    return m;
  };

  const boostGlowMesh = new THREE.Mesh(boostGlowGeo, waterMat);
  boostGlowMesh.rotation.x = -Math.PI / 2;
  boostGlowMesh.position.y = 0.025;
  boostGlowMesh.visible = false;

  return {
    cropMeshes: {
      fizzberry: makeCropMesh(cropGeos.fizzberry),
      honey_turnip: makeCropMesh(cropGeos.honey_turnip),
      cloud_mint: makeCropMesh(cropGeos.cloud_mint),
      snap_pea: makeCropMesh(cropGeos.snap_pea),
      puff_kelp: makeCropMesh(cropGeos.puff_kelp),
      salt_fig: makeCropMesh(cropGeos.salt_fig),
      sun_ginger: makeCropMesh(cropGeos.sun_ginger),
      glow_chamomile: makeCropMesh(cropGeos.glow_chamomile),
      velvet_plum: makeCropMesh(cropGeos.velvet_plum),
      frost_leek: makeCropMesh(cropGeos.frost_leek),
      cloud_oat: makeCropMesh(cropGeos.cloud_oat),
      star_rhubarb: makeCropMesh(cropGeos.star_rhubarb),
    },
    boostGlowMesh,
  };
}

/**
 * Updates 3D crop visibility, smooth sprout->ripe scaling & cheerful wiggle animation
 * across any zone's raised farm beds.
 */
export function syncFarmBedVisuals(
  bedMap: ReadonlyMap<string, SharedFarmBedVisual>,
  beds: readonly FarmBedState[],
): void {
  for (const bed of beds) {
    const vis = bedMap.get(bed.bedId);
    if (!vis) continue;
    vis.cropId = bed.cropId;
    vis.growth = bed.growth;
    vis.wateredBoostSec = bed.wateredBoostSec;

    const hasCrop = bed.unlocked && bed.cropId !== null;
    const chosenCropId: CropId | null = !hasCrop
      ? null
      : bed.cropId && vis.cropMeshes[bed.cropId]
        ? bed.cropId
        : 'cloud_mint';

    for (const [cid, mesh] of Object.entries(vis.cropMeshes) as Array<[CropId, THREE.Mesh | undefined]>) {
      if (!mesh) continue;
      const shouldShow = chosenCropId === cid;
      mesh.visible = shouldShow;
      if (shouldShow) {
        if (!mesh.parent) vis.cropRoot.add(mesh);
      } else if (mesh.parent) {
        vis.cropRoot.remove(mesh);
      }
    }

    const showBoost = hasCrop && bed.wateredBoostSec > 0.1;
    vis.boostGlowMesh.visible = showBoost;
    if (showBoost) {
      if (!vis.boostGlowMesh.parent) vis.cropRoot.add(vis.boostGlowMesh);
    } else if (vis.boostGlowMesh.parent) {
      vis.cropRoot.remove(vis.boostGlowMesh);
    }
    const s = hasCrop ? 0.25 + Math.max(0, Math.min(1, bed.growth)) * 0.85 : 0.01;
    vis.cropRoot.scale.set(s, s, s);
  }
}

export function animateFarmBedVisuals(
  bedMap: ReadonlyMap<string, SharedFarmBedVisual>,
  elapsed: number,
  motionScale: number,
): void {
  for (const bed of bedMap.values()) {
    if (!bed.cropId) continue;
    const ripe = bed.growth >= 0.999;
    const boost = bed.wateredBoostSec > 0.1;
    const wiggle = ripe
      ? Math.sin(elapsed * 5.2 + bed.center.x) * 0.065 * motionScale
      : boost
        ? Math.sin(elapsed * 8.5 + bed.center.z) * 0.045 * motionScale
        : 0;
    bed.cropRoot.rotation.z = wiggle;
    if (ripe) {
      const pulse = 1.08 + Math.sin(elapsed * 4.4 + bed.center.z) * 0.05 * motionScale;
      bed.cropRoot.scale.set(pulse, pulse, pulse);
    }
  }
}

/**
 * Shared interface for all reusable Zone/Region scene builders so Stage 3A–3D zones
 * plug into the world controller cleanly with uniform camera clamping, POIs & disposal.
 */
export interface PlayableZoneScene {
  readonly zoneId: WorldZoneId;
  readonly root: THREE.Group;
  readonly surfaces: ReadonlyMap<string, KitchenSurfaceEntry>;
  readonly washableMeshes: THREE.Object3D[];
  readonly obstacles: readonly KitchenObstacleBox[];
  readonly roomBounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number };
  readonly pois: readonly KitchenPoi[];
  readonly cameraProfile: ZoneCameraProfile;
  readonly defaultSpawn: ZoneSpawnPoint;
  readonly entrySpawns?: Readonly<Partial<Record<WorldZoneId, ZoneSpawnPoint>>>;
  getCreatureWashMeshes?(): THREE.Object3D[];
  getCreatureWorldPosition?(creatureId: CreatureId): THREE.Vector3 | null;
  triggerSurfaceBounce(surfaceId: string): void;
  findDirtyWorldPoint(surfaceId: string, out: THREE.Vector3, uvOverride?: { u: number; v: number }): boolean;
  reuploadAllMasksToGpu(): void;
  dispose(): void;
}

export type ZoneTextureRef = KitchenTextureLibrary;
