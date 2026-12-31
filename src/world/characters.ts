import * as THREE from 'three';
import type { GadgetId, GadgetTier } from '../core/types';
import { PERSONAL_DETAILS, type CupPersonalSpec } from '../data/personal';
import type { KitchenTextureLibrary } from '../render/textures';
import {
  ensureVertexColors,
  mergeColoredGeometries,
  transformGeometry,
  type ColoredGeoPart,
} from './washableGeometry';

// ---------------------------------------------------------------------------
// 1. Maren (Player Character + Gran's Copper Backpack Washer & Brass Nozzle)
//    Batched per rigid animated limb: 10 draw calls total!
// ---------------------------------------------------------------------------

export interface MarenRig {
  readonly root: THREE.Group;
  getNozzleTipWorldPosition(out: THREE.Vector3): THREE.Vector3;
  setEquippedGadget(gadgetId: GadgetId): void;
  setGadgetTier?(gadgetId: GadgetId, tier: GadgetTier): void;
  setGoldenCharmCount(count: number): void;
  triggerCelebration(): void;
  update(
    dtSec: number,
    moveSpeedNorm: number,
    spraying: boolean,
    aimWorldPoint: THREE.Vector3 | null,
    reducedMotion: boolean,
    hopHeightOffset?: number,
    gliding?: boolean,
  ): void;
  dispose(): void;
}

/**
 * Handmade ceramic-and-wool toy-diorama Maren (~1.55 m tall, ~3.5 heads proportion):
 * berry knitted cardigan, buttercream pocketed apron, mustard wellies, chestnut bun
 * with sage ribbon, and Gran's heirloom Copper Backpack Washer with sloshing glass
 * reservoir, pressure gauge needle, coiled hose, and aiming brass nozzle.
 */
export function createMarenCharacter(textures: KitchenTextureLibrary): MarenRig {
  const root = new THREE.Group();
  root.name = 'Maren';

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

  // Unified OpaquePBR signature (map + vertexColors, no bumpMap) so EVERY character & world mesh shares 1 WebGL program!
  const toyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.03,
    }),
  );
  const copperBrassMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.hammeredCopper,
      metalness: 0.78,
      roughness: 0.27,
    }),
  );
  const glassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#DDF6FA',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.1,
      metalness: 0.05,
      transparent: true,
      opacity: 0.45,
    }),
  );
  const waterLiquidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#63CBE0',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.16,
      emissive: '#3CA4BC',
      emissiveIntensity: 0.18,
    }),
  );
  const needleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#C9524A',
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.45,
    }),
  );

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // --- Left & Right Legs + Mustard Wellingtons (1 draw call per leg) ---
  const buildLeg = (sideX: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(sideX, 0.56, 0);

    const parts: ColoredGeoPart[] = [
      {
        geometry: transformGeometry(new THREE.CapsuleGeometry(0.088, 0.2, 6, 12), [0, -0.14, 0]),
        color: '#4E6774',
      },
      {
        geometry: transformGeometry(new THREE.CylinderGeometry(0.095, 0.088, 0.28, 16), [0, -0.39, 0]),
        color: '#E6B038',
      },
      {
        geometry: transformGeometry(new THREE.TorusGeometry(0.095, 0.02, 8, 16), [0, -0.255, 0], [Math.PI / 2, 0, 0]),
        color: '#E6B038',
      },
      {
        geometry: transformGeometry(new THREE.CapsuleGeometry(0.082, 0.1, 6, 12), [0, -0.5, 0.055], [Math.PI / 2, 0, 0]),
        color: '#E6B038',
      },
    ];
  const legMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(parts)), toyMat);
  legMesh.castShadow = false;
  leg.add(legMesh);
    return leg;
  };

  const leftLeg = buildLeg(-0.145);
  const rightLeg = buildLeg(0.145);
  bodyPivot.add(leftLeg, rightLeg);

  // --- Torso + Head + Leather Straps & Coiled Supply Hose (merged into 1 sculptural toy mesh!) ---
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.56, 0);
  bodyPivot.add(upperBody);

  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.27, 0.0),
    new THREE.Vector2(0.25, 0.14),
    new THREE.Vector2(0.21, 0.34),
    new THREE.Vector2(0.23, 0.52),
    new THREE.Vector2(0.14, 0.62),
    new THREE.Vector2(0.0, 0.63),
  ];

  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0.24, -0.28),
    new THREE.Vector3(0.32, 0.18, -0.14),
    new THREE.Vector3(0.34, 0.22, 0.12),
    new THREE.Vector3(0.26, 0.36, 0.28),
  ]);

  const torsoAndHeadParts: ColoredGeoPart[] = [
    // Berry cardigan body
    { geometry: new THREE.LatheGeometry(torsoProfile, 20), color: '#C9524A' },
    // Buttercream apron panel, pocket & collar
    {
      geometry: transformGeometry(
        new THREE.CylinderGeometry(0.218, 0.276, 0.52, 16, 1, false, -0.78, 1.56),
        [0, 0.27, 0.012],
      ),
      color: '#FFF6E2',
    },
    {
      geometry: transformGeometry(
        new THREE.CapsuleGeometry(0.065, 0.08, 6, 10),
        [0, 0.2, 0.245],
        [0, 0, Math.PI / 2],
        [1, 1, 0.42],
      ),
      color: '#FFF6E2',
    },
    {
      geometry: transformGeometry(new THREE.TorusGeometry(0.145, 0.032, 8, 18), [0, 0.59, 0.01], [Math.PI / 2, 0, 0]),
      color: '#FFF6E2',
    },
    // Leather backpack mount + coiled braided hose + white gauge dial face
    {
      geometry: transformGeometry(
        new THREE.CapsuleGeometry(0.13, 0.14, 6, 12),
        [0, 0.36, -0.21],
        [0, 0, 0],
        [1.3, 1.0, 0.3],
      ),
      color: '#7E4F32',
    },
    { geometry: new THREE.TubeGeometry(hoseCurve, 14, 0.018, 8, false), color: '#7E4F32' },
    {
      geometry: transformGeometry(new THREE.CircleGeometry(0.04, 14), [0, 0.58, -0.369], [0, Math.PI, 0]),
      color: '#FFF6E2',
    },
    // Ceramic-doll head (at y = 0.78, z = 0.01)
    {
      geometry: transformGeometry(new THREE.SphereGeometry(0.205, 20, 16), [0, 0.78, 0.01], [0, 0, 0], [1, 0.96, 0.96]),
      color: '#F2CCB0',
    },
    // Chestnut hair cap, side waves, bun & sage ribbon
    {
      geometry: transformGeometry(
        new THREE.SphereGeometry(0.218, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        [0, 0.8, -0.01],
        [-0.26, 0, 0],
      ),
      color: '#6E452F',
    },
    {
      geometry: transformGeometry(new THREE.SphereGeometry(0.09, 10, 8), [-0.1, 0.915, 0.135], [0, 0, 0], [1.2, 0.65, 0.8]),
      color: '#6E452F',
    },
    {
      geometry: transformGeometry(new THREE.SphereGeometry(0.09, 10, 8), [0.1, 0.915, 0.135], [0, 0, 0], [1.2, 0.65, 0.8]),
      color: '#6E452F',
    },
    {
      geometry: transformGeometry(new THREE.SphereGeometry(0.105, 14, 12), [0, 0.97, -0.135]),
      color: '#6E452F',
    },
    {
      geometry: transformGeometry(new THREE.TorusGeometry(0.095, 0.022, 8, 16), [0, 0.95, -0.105], [Math.PI * 0.32, 0, 0]),
      color: '#7DA88B',
    },
    // Eyes, button nose & rosy cheeks
    { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 8, 8), [-0.072, 0.795, 0.195]), color: '#2B201A' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.024, 8, 8), [0.072, 0.795, 0.195]), color: '#2B201A' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 8), [0, 0.762, 0.212]), color: '#F2CCB0' },
    {
      geometry: transformGeometry(new THREE.SphereGeometry(0.036, 8, 8), [-0.115, 0.745, 0.175], [0, 0, 0], [1.1, 0.65, 0.5]),
      color: '#E99588',
    },
    {
      geometry: transformGeometry(new THREE.SphereGeometry(0.036, 8, 8), [0.115, 0.745, 0.175], [0, 0, 0], [1.1, 0.65, 0.5]),
      color: '#E99588',
    },
  ];
  const torsoMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(torsoAndHeadParts)), toyMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  upperBody.add(torsoMesh);

  // --- Gran's Copper Backpack Washer Metallic Assembly (1 draw call!) ---
  const copperParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.088, 0.24, 8, 14), [-0.105, 0.38, -0.3]), color: '#FFFFFF' },
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.088, 0.24, 8, 14), [0.105, 0.38, -0.3]), color: '#FFFFFF' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.042, 0.052, 0.05, 12), [-0.105, 0.58, -0.3]), color: '#FFE2A8' },
    { geometry: transformGeometry(new THREE.CylinderGeometry(0.042, 0.052, 0.05, 12), [0.105, 0.58, -0.3]), color: '#FFE2A8' },
    {
      geometry: transformGeometry(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 10), [0, 0.58, -0.3], [0, 0, Math.PI / 2]),
      color: '#FFE2A8',
    },
    {
      geometry: transformGeometry(new THREE.CylinderGeometry(0.05, 0.05, 0.024, 14), [0, 0.58, -0.355], [Math.PI / 2, 0, 0]),
      color: '#FFE2A8',
    },
  ];
  const backpackMetal = new THREE.Mesh(trackGeo(mergeColoredGeometries(copperParts)), copperBrassMat);
  backpackMetal.castShadow = true;
  upperBody.add(backpackMetal);

  // Glass sight-chamber, sloshing water, and quivering pressure needle (3 tiny animated meshes)
  const chamberGlass = new THREE.Mesh(
    trackGeo(ensureVertexColors(new THREE.CylinderGeometry(0.052, 0.052, 0.22, 14))),
    glassMat,
  );
  chamberGlass.position.set(0, 0.4, -0.355);
  upperBody.add(chamberGlass);

  const waterInside = new THREE.Mesh(
    trackGeo(ensureVertexColors(new THREE.CylinderGeometry(0.042, 0.042, 0.15, 12))),
    waterLiquidMat,
  );
  waterInside.position.set(0, 0.375, -0.355);
  upperBody.add(waterInside);

  const gaugeNeedle = new THREE.Mesh(
    trackGeo(ensureVertexColors(new THREE.BoxGeometry(0.008, 0.032, 0.004))),
    needleMat,
  );
  gaugeNeedle.position.set(0, 0.58, -0.373);
  upperBody.add(gaugeNeedle);

  // Gleaming Golden Kettle Charms dangling cheerfully along Gran's copper backpack rails (up to 6 charms batched in 1 draw call!)
  const charmMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F5CA4C',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#E6A82E',
      emissiveIntensity: 0.35,
      metalness: 0.82,
      roughness: 0.22,
    }),
  );
  const charmSlots: ReadonlyArray<readonly [number, number, number]> = [
    [-0.18, 0.24, -0.31],
    [0.0, 0.21, -0.33],
    [0.18, 0.24, -0.31],
    [-0.14, 0.13, -0.32],
    [0.0, 0.11, -0.34],
    [0.14, 0.13, -0.32],
    [-0.12, 0.02, -0.31],
    [0.0, 0.0, -0.33],
    [0.12, 0.02, -0.31],
    [-0.16, 0.34, -0.3],
    [0.0, 0.33, -0.32],
    [0.16, 0.34, -0.3],
  ];
  const charmRackGroup = new THREE.Group();
  upperBody.add(charmRackGroup);
  let charmRackMesh: THREE.Mesh | null = null;
  let lastBuiltCharmCount = 0;

  const rebuildCharmRack = (count: number): void => {
    const visibleCount = Math.max(0, Math.min(charmSlots.length, Math.floor(count)));
    if (visibleCount === lastBuiltCharmCount) return;
    lastBuiltCharmCount = visibleCount;
    if (charmRackMesh) {
      charmRackGroup.remove(charmRackMesh);
      charmRackMesh.geometry.dispose();
      charmRackMesh = null;
    }
    if (visibleCount === 0) return;
    const parts: ColoredGeoPart[] = [];
    for (let i = 0; i < visibleCount; i += 1) {
      const [cx, cy, cz] = charmSlots[i];
      parts.push(
        { geometry: transformGeometry(new THREE.SphereGeometry(0.038, 10, 8), [cx, cy - 0.036, cz]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.032, 0.007, 6, 10, Math.PI), [cx, cy, cz]), color: '#FFF2A8' },
        { geometry: transformGeometry(new THREE.ConeGeometry(0.013, 0.032, 6), [cx + 0.034, cy - 0.03, cz], [0, 0, -0.95]), color: '#FFE880' },
      );
    }
    charmRackMesh = new THREE.Mesh(mergeColoredGeometries(parts), charmMat);
    charmRackGroup.add(charmRackMesh);
  };

  // Cosy Kettle-Jet Hopper pastel mint-and-cream umbrella-glide canopy (pops open smoothly while hopping/gliding!)
  const glideCanopy = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.ConeGeometry(0.56, 0.24, 10), [0, 1.48, -0.04]), color: '#9BE3C6' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.54, 0.025, 6, 14), [0, 1.37, -0.04], [Math.PI / 2, 0, 0]), color: '#FFF6E2' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 6), [0, 1.15, -0.18]), color: '#E0AF4E' },
      ]),
    ),
    toyMat,
  );

  // --- Left Arm (1 draw call) ---
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.25, 0.5, 0.02);
  upperBody.add(leftArm);
  const leftArmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CapsuleGeometry(0.064, 0.22, 6, 12), [0, -0.14, 0]), color: '#C9524A' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.058, 10, 10), [0, -0.29, 0]), color: '#F2CCB0' },
      ]),
    ),
    toyMat,
  );
  leftArm.add(leftArmMesh);

  // --- Right Arm + Gran's Brass Nozzle (snugly anchored at shoulder pivot with joint ball -> zero detachment!) ---
  const rightArm = new THREE.Group();
  rightArm.position.set(0.21, 0.49, 0.01);
  upperBody.add(rightArm);

  const rightArmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        // Rounded cardigan shoulder joint anchored directly inside upper torso so zero gap at any aim angle!
        { geometry: transformGeometry(new THREE.SphereGeometry(0.086, 12, 10), [0, 0, 0]), color: '#C9524A' },
        {
          geometry: transformGeometry(new THREE.CapsuleGeometry(0.064, 0.22, 6, 12), [0.03, -0.02, 0.1], [-Math.PI * 0.4, 0.18, 0]),
          color: '#C9524A',
        },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.058, 10, 10), [0.08, -0.06, 0.24]), color: '#F2CCB0' },
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.026, 0.032, 0.18, 10), [0.09, -0.05, 0.28], [Math.PI / 2, 0, 0]),
          color: '#7E4F32',
        },
      ]),
    ),
    toyMat,
  );
  rightArmMesh.castShadow = true;
  rightArm.add(rightArmMesh);

  const nozzleGroup = new THREE.Group();
  nozzleGroup.position.set(0.09, -0.05, 0.28);
  rightArm.add(nozzleGroup);

  const nozzleMetal = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.022, 0.028, 0.28, 12), [0, 0, 0.2], [Math.PI / 2, 0, 0]),
          color: '#FFFFFF',
        },
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.044, 0.022, 0.08, 14), [0, 0, 0.37], [Math.PI / 2, 0, 0]),
          color: '#FFE2A8',
        },
      ]),
    ),
    copperBrassMat,
  );
  nozzleMetal.castShadow = true;
  nozzleGroup.add(nozzleMetal);

  // Mk II copper collar & Mk III golden-brass filigree twin-cone nozzle trim!
  const mk2Trim = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.TorusGeometry(0.042, 0.011, 8, 14), [0, 0, 0.29]), color: '#E8955A' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.048, 0.038, 0.04, 12), [0, 0, 0.33], [Math.PI / 2, 0, 0]), color: '#F0B65E' },
      ]),
    ),
    copperBrassMat,
  );

  const mk3Trim = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.TorusGeometry(0.056, 0.012, 8, 16), [0, 0, 0.36]), color: '#FFE680' },
        { geometry: transformGeometry(new THREE.BoxGeometry(0.11, 0.016, 0.09), [0, 0, 0.33]), color: '#F5C954' },
        { geometry: transformGeometry(new THREE.BoxGeometry(0.016, 0.11, 0.09), [0, 0, 0.33]), color: '#F5C954' },
      ]),
    ),
    charmMat,
  );

  // Rotary brass pastry-whisk cage attached smoothly at nozzle tip when `whisk_spinner` is equipped!
  const whiskCage = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.TorusGeometry(0.068, 0.008, 6, 12), [0, 0, 0.44]), color: '#FFE066' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.068, 0.008, 6, 12), [0, 0, 0.44], [0, Math.PI / 2, 0]), color: '#F5C44C' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.068, 0.008, 6, 12), [0, 0, 0.44], [Math.PI / 2, 0, 0]), color: '#FFE888' },
      ]),
    ),
    charmMat,
  );

  // Faceted pastel-crystal Rainbow Prism nozzle head attached smoothly when `prism_sprayer` is equipped!
  const prismCrystal = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.OctahedronGeometry(0.072, 0), [0, 0, 0.44]), color: '#F5C4FF' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.078, 0.011, 6, 12), [0, 0, 0.38]), color: '#FFE480' },
      ]),
    ),
    charmMat,
  );

  // Brass pleated accordion-bellows collar attached smoothly when `gale_bellows` is equipped!
  const bellowsHead = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.072, 0.044, 0.12, 10), [0, 0, 0.36], [Math.PI / 2, 0, 0]), color: '#D49A5A' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.068, 0.012, 6, 12), [0, 0, 0.42]), color: '#E8BE5E' },
      ]),
    ),
    copperBrassMat,
  );

  const nozzleTip = new THREE.Object3D();
  nozzleTip.position.set(0, 0, 0.42);
  nozzleGroup.add(nozzleTip);

  let walkPhase = 0;
  let celebrationTimer = 0;
  let animTime = 0;
  let equippedGadget: GadgetId = 'brass_nozzle';
  let goldenCharmCount = 0;
  const gadgetTiers: Partial<Record<GadgetId, GadgetTier>> = {
    brass_nozzle: 1,
    suds_cannon: 1,
  };
  const _localAim = new THREE.Vector3();

  const refreshNozzleTierVisuals = (): void => {
    const tier = gadgetTiers[equippedGadget] ?? 1;
    if (tier >= 2) {
      if (!mk2Trim.parent) nozzleGroup.add(mk2Trim);
    } else if (mk2Trim.parent) {
      nozzleGroup.remove(mk2Trim);
    }
    if (tier >= 3) {
      if (!mk3Trim.parent) nozzleGroup.add(mk3Trim);
    } else if (mk3Trim.parent) {
      nozzleGroup.remove(mk3Trim);
    }
  };

  return {
    root,
    getNozzleTipWorldPosition(out: THREE.Vector3): THREE.Vector3 {
      root.updateWorldMatrix(true, true);
      return nozzleTip.getWorldPosition(out);
    },
    setEquippedGadget(gadgetId: GadgetId): void {
      equippedGadget = gadgetId;
      if (gadgetId === 'suds_cannon') {
        waterLiquidMat.color.set('#D6FFF6');
        waterLiquidMat.emissive.set('#84E6D4');
        nozzleMetal.scale.set(1.42, 1.42, 1.05);
      } else if (gadgetId === 'pressure_lance') {
        waterLiquidMat.color.set('#6CF2C2');
        waterLiquidMat.emissive.set('#3AD49D');
        nozzleMetal.scale.set(0.76, 0.76, 1.55);
      } else if (gadgetId === 'kettle_hopper') {
        waterLiquidMat.color.set('#FFE9A8');
        waterLiquidMat.emissive.set('#F5BE4C');
        nozzleMetal.scale.set(1.18, 1.18, 0.92);
      } else if (gadgetId === 'steam_wand') {
        waterLiquidMat.color.set('#FFD88A');
        waterLiquidMat.emissive.set('#F0A638');
        nozzleMetal.scale.set(1.26, 1.26, 1.32);
      } else if (gadgetId === 'whisk_spinner') {
        waterLiquidMat.color.set('#C6FFE6');
        waterLiquidMat.emissive.set('#62E2B6');
        nozzleMetal.scale.set(1.12, 1.12, 1.05);
      } else if (gadgetId === 'gale_bellows') {
        waterLiquidMat.color.set('#DCF4FF');
        waterLiquidMat.emissive.set('#8ED4F5');
        nozzleMetal.scale.set(1.36, 1.36, 1.02);
      } else if (gadgetId === 'prism_sprayer') {
        waterLiquidMat.color.set('#FFD8F8');
        waterLiquidMat.emissive.set('#E696F2');
        nozzleMetal.scale.set(1.22, 1.22, 1.18);
      } else {
        waterLiquidMat.color.set('#63CBE0');
        waterLiquidMat.emissive.set('#3CA4BC');
        nozzleMetal.scale.set(1, 1, 1);
      }
      if (gadgetId === 'whisk_spinner') {
        if (!whiskCage.parent) nozzleGroup.add(whiskCage);
      } else if (whiskCage.parent) {
        nozzleGroup.remove(whiskCage);
      }
      if (gadgetId === 'prism_sprayer') {
        if (!prismCrystal.parent) nozzleGroup.add(prismCrystal);
      } else if (prismCrystal.parent) {
        nozzleGroup.remove(prismCrystal);
      }
      if (gadgetId === 'gale_bellows') {
        if (!bellowsHead.parent) nozzleGroup.add(bellowsHead);
      } else if (bellowsHead.parent) {
        nozzleGroup.remove(bellowsHead);
      }
      refreshNozzleTierVisuals();
    },
    setGadgetTier(gadgetId: GadgetId, tier: GadgetTier): void {
      gadgetTiers[gadgetId] = tier;
      refreshNozzleTierVisuals();
    },
    setGoldenCharmCount(count: number): void {
      goldenCharmCount = Math.max(0, count);
      rebuildCharmRack(goldenCharmCount);
      // Warm golden shimmer intensifies across 3 / 6 / 9 / 12 (Gran's Master Shine!)
      charmMat.emissiveIntensity =
        goldenCharmCount >= 12 ? 1.25 : goldenCharmCount >= 9 ? 1.05 : goldenCharmCount >= 6 ? 0.85 : goldenCharmCount >= 3 ? 0.65 : 0.35;
    },
    triggerCelebration(): void {
      celebrationTimer = 0.72;
    },
    update(dtSec, moveSpeedNorm, spraying, aimWorldPoint, reducedMotion, hopHeightOffset = 0, gliding = false): void {
      const dt = Math.min(dtSec, 0.05);
      animTime += dt;

      const moving = moveSpeedNorm > 0.05;
      walkPhase += dt * (moving ? 6.5 + moveSpeedNorm * 4.5 : 1.4);
      const swing = moving ? Math.sin(walkPhase) * 0.48 * moveSpeedNorm : 0;
      const motionScale = reducedMotion ? 0.3 : 1.0;

      leftLeg.rotation.x = swing * motionScale;
      rightLeg.rotation.x = -swing * motionScale;
      leftArm.rotation.x = -swing * 0.75 * motionScale;

      let hopY = 0;
      if (celebrationTimer > 0) {
        celebrationTimer = Math.max(0, celebrationTimer - dt);
        const p = 1 - celebrationTimer / 0.72;
        hopY = Math.sin(p * Math.PI) * 0.22 * motionScale;
      }
      const walkBob = moving && hopHeightOffset < 0.05
        ? Math.abs(Math.sin(walkPhase)) * 0.055 * moveSpeedNorm * motionScale
        : Math.sin(animTime * 2.2) * 0.012;
      bodyPivot.position.y = walkBob + hopY + Math.max(0, hopHeightOffset);

      // Show cosy mint umbrella-glide canopy smoothly while airborne/gliding with Kettle-Jet Hopper!
      if (gliding && hopHeightOffset > 0.15) {
        if (!glideCanopy.parent) upperBody.add(glideCanopy);
        glideCanopy.rotation.y = animTime * 0.8 * motionScale;
      } else if (glideCanopy.parent) {
        upperBody.remove(glideCanopy);
      }

      waterInside.rotation.z = Math.sin(animTime * 4.2) * (moving ? 0.14 : 0.04) * motionScale;
      gaugeNeedle.rotation.z = spraying
        ? -0.9 + Math.sin(animTime * 34) * 0.18 * motionScale
        : 0.45 + Math.sin(animTime * 1.8) * 0.05;

      if (aimWorldPoint && (spraying || !moving)) {
        _localAim.copy(aimWorldPoint);
        upperBody.worldToLocal(_localAim);
        const dx = _localAim.x - rightArm.position.x;
        const dy = _localAim.y - (rightArm.position.y - 0.08);
        const dz = Math.max(0.25, _localAim.z - rightArm.position.z);
        const targetPitch = Math.max(-0.55, Math.min(0.65, -Math.atan2(dy, Math.hypot(dx, dz))));
        const targetYaw = Math.max(-0.55, Math.min(0.55, Math.atan2(dx, dz)));
        rightArm.rotation.x += (targetPitch - rightArm.rotation.x) * Math.min(1, dt * 12);
        rightArm.rotation.y += (targetYaw - rightArm.rotation.y) * Math.min(1, dt * 12);
      } else {
        rightArm.rotation.x += (0 - rightArm.rotation.x) * Math.min(1, dt * 8);
        rightArm.rotation.y += (0 - rightArm.rotation.y) * Math.min(1, dt * 8);
      }

      // Gently swing earned Golden Kettle Charms rack!
      if (charmRackMesh) {
        charmRackGroup.rotation.z = Math.sin(animTime * 4.6) * (moving ? 0.16 : 0.05) * motionScale;
      }
      if (mk3Trim.parent && !reducedMotion) {
        mk3Trim.rotation.z = animTime * (spraying ? 4.5 : 0.9);
      }
      if (whiskCage.parent && !reducedMotion) {
        whiskCage.rotation.z = animTime * (spraying ? 14.0 : 2.6);
      }
      if (prismCrystal.parent && !reducedMotion) {
        prismCrystal.rotation.z = animTime * (spraying ? 6.5 : 1.8);
      }
      const targetScaleXY =
        equippedGadget === 'suds_cannon'
          ? 1.42
          : equippedGadget === 'pressure_lance'
            ? 0.76
            : equippedGadget === 'steam_wand'
              ? 1.26
              : equippedGadget === 'kettle_hopper'
                ? 1.18
                : equippedGadget === 'whisk_spinner'
                  ? 1.12
                  : equippedGadget === 'gale_bellows'
                    ? 1.36
                    : equippedGadget === 'prism_sprayer'
                      ? 1.22
                      : 1.0;
      const targetScaleZ =
        equippedGadget === 'pressure_lance'
          ? 1.55
          : equippedGadget === 'steam_wand'
            ? 1.32
            : equippedGadget === 'prism_sprayer'
              ? 1.18
              : equippedGadget === 'suds_cannon' || equippedGadget === 'whisk_spinner'
                ? 1.05
                : 1.0;
      nozzleMetal.scale.x += (targetScaleXY - nozzleMetal.scale.x) * Math.min(1, dt * 10);
      nozzleMetal.scale.y = nozzleMetal.scale.x;
      nozzleMetal.scale.z += (targetScaleZ - nozzleMetal.scale.z) * Math.min(1, dt * 10);

      nozzleGroup.position.z = 0.28 + (spraying && !reducedMotion ? Math.sin(animTime * 46) * 0.008 : 0);
    },
    dispose(): void {
      if (charmRackMesh) {
        charmRackMesh.geometry.dispose();
        charmRackMesh = null;
      }
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Bram (Lovable Husband — Flour-Dusted Apron, Tweed Waistcoat & Crooked Brass Specs)
//    Batched per animated rig part: 6 draw calls total!
// ---------------------------------------------------------------------------

export interface BramRig {
  readonly root: THREE.Group;
  triggerReaction(mood: 'wave' | 'laugh' | 'talk'): void;
  update(dtSec: number, lookTargetWorld: THREE.Vector3, reducedMotion: boolean): void;
  dispose(): void;
}

export function createBramCharacter(textures: KitchenTextureLibrary): BramRig {
  const root = new THREE.Group();
  root.name = 'Bram';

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

  const toyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.78,
    }),
  );
  const towelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.checkeredTeaTowel,
      vertexColors: true,
      roughness: 0.86,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#DFB052',
      map: textures.whitePixel,
      vertexColors: true,
      metalness: 0.82,
      roughness: 0.25,
    }),
  );

  // Legs & boots merged into 1 draw call
  const legParts: ColoredGeoPart[] = [];
  for (const sx of [-0.15, 0.15]) {
    legParts.push(
      { geometry: transformGeometry(new THREE.CapsuleGeometry(0.095, 0.36, 6, 12), [sx, 0.34, 0]), color: '#584B3F' },
      {
        geometry: transformGeometry(new THREE.CapsuleGeometry(0.088, 0.11, 6, 10), [sx, 0.085, 0.06], [Math.PI / 2, 0, 0]),
        color: '#5D3C27',
      },
    );
  }
  const legsMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(legParts)), toyMat);
  legsMesh.castShadow = true;
  root.add(legsMesh);

  // Upper body with gentle warm stoop
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.62, 0);
  torsoPivot.rotation.x = 0.06;
  root.add(torsoPivot);

  const torsoMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.22, 0.27, 0.68, 18), [0, 0.34, 0]), color: '#93835E' },
        {
          geometry: transformGeometry(
            new THREE.CylinderGeometry(0.25, 0.295, 0.42, 16, 1, false, -0.95, 1.9),
            [0, 0.18, 0.015],
          ),
          color: '#F9F2E2',
        },
      ]),
    ),
    toyMat,
  );
  torsoMesh.castShadow = true;
  torsoPivot.add(torsoMesh);

  // Red-checked tea towel tucked into waist
  const teaTowel = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.BoxGeometry(0.07, 0.32, 0.16))), towelMat);
  teaTowel.position.set(-0.27, 0.18, 0.06);
  teaTowel.rotation.z = 0.18;
  torsoPivot.add(teaTowel);

  // Head + tousled hair + warm grin (1 draw call) + crooked round brass spectacles (1 draw call)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.85, 0.02);
  torsoPivot.add(headGroup);

  const headMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.SphereGeometry(0.215, 20, 16), [0, 0, 0], [0, 0, 0], [0.98, 1.04, 0.96]), color: '#F0C3A4' },
        {
          geometry: transformGeometry(
            new THREE.SphereGeometry(0.225, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56),
            [0, 0.03, -0.02],
            [-0.22, 0, 0],
          ),
          color: '#7D4F30',
        },
        {
          geometry: transformGeometry(new THREE.SphereGeometry(0.085, 10, 8), [0.08, 0.21, 0.07], [0, 0, -0.35], [1.2, 0.7, 0.9]),
          color: '#7D4F30',
        },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 8), [-0.075, 0.02, 0.195]), color: '#2B201A' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 8), [0.075, 0.02, 0.195]), color: '#2B201A' },
        {
          geometry: transformGeometry(new THREE.TorusGeometry(0.055, 0.012, 8, 14, Math.PI), [0, -0.055, 0.192], [0, 0, Math.PI]),
          color: '#2B201A',
        },
      ]),
    ),
    toyMat,
  );
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Signature playfully crooked round brass spectacles (1 draw call)
  const specsMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.TorusGeometry(0.052, 0.008, 8, 16), [-0.072, 0, 0]), color: '#FFFFFF' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.052, 0.008, 8, 16), [0.072, 0, 0]), color: '#FFFFFF' },
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 8), [0, 0, 0], [0, 0, Math.PI / 2]),
          color: '#FFFFFF',
        },
      ]),
    ),
    brassMat,
  );
  specsMesh.position.set(0, 0.02, 0.206);
  specsMesh.rotation.z = 0.09;
  headGroup.add(specsMesh);

  // Left arm + wooden stirring spoon (1 draw call)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.27, 0.57, 0.02);
  torsoPivot.add(leftArm);
  const leftArmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CapsuleGeometry(0.068, 0.25, 6, 12), [0, -0.15, 0.06], [-0.35, 0, 0]), color: '#FFF6E6' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 10, 10), [0, -0.27, 0.17]), color: '#F0C3A4' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), [0, -0.18, 0.24], [0.35, 0, 0]), color: '#B87E45' },
        {
          geometry: transformGeometry(new THREE.SphereGeometry(0.045, 10, 8), [0, -0.02, 0.3], [0, 0, 0], [0.85, 1.25, 0.4]),
          color: '#B87E45',
        },
      ]),
    ),
    toyMat,
  );
  leftArmMesh.castShadow = true;
  leftArm.add(leftArmMesh);

  // Right arm (1 draw call)
  const rightArm = new THREE.Group();
  rightArm.position.set(0.27, 0.57, 0.02);
  torsoPivot.add(rightArm);
  const rightArmMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CapsuleGeometry(0.068, 0.25, 6, 12), [0, -0.15, 0.06], [-0.25, 0, 0]), color: '#FFF6E6' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.06, 10, 10), [0, -0.29, 0.14]), color: '#F0C3A4' },
      ]),
    ),
    toyMat,
  );
  rightArmMesh.castShadow = true;
  rightArm.add(rightArmMesh);

  let elapsed = 0;
  let reactionMood: 'idle' | 'wave' | 'laugh' | 'talk' = 'idle';
  let reactionTimer = 0;
  const _localTarget = new THREE.Vector3();

  return {
    root,
    triggerReaction(mood): void {
      reactionMood = mood;
      reactionTimer = mood === 'wave' ? 2.1 : 1.6;
    },
    update(dtSec, lookTargetWorld, reducedMotion): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      _localTarget.copy(lookTargetWorld);
      root.worldToLocal(_localTarget);
      const desiredHeadYaw = Math.max(-0.85, Math.min(0.85, Math.atan2(_localTarget.x, _localTarget.z)));
      headGroup.rotation.y += (desiredHeadYaw - headGroup.rotation.y) * Math.min(1, dt * 4.5);

      torsoPivot.position.y = 0.62 + Math.sin(elapsed * 2.0) * 0.012 * m;

      if (reactionTimer > 0) {
        reactionTimer = Math.max(0, reactionTimer - dt);
        if (reactionMood === 'wave') {
          rightArm.rotation.z = 2.35 + Math.sin(elapsed * 11) * 0.25 * m;
          rightArm.rotation.x = -0.25;
        } else if (reactionMood === 'laugh') {
          torsoPivot.position.y += Math.abs(Math.sin(elapsed * 12)) * 0.045 * m;
          rightArm.rotation.z = 0.35;
          leftArm.rotation.x = Math.sin(elapsed * 10) * 0.18 * m;
        } else {
          rightArm.rotation.x = -0.55 + Math.sin(elapsed * 7) * 0.2 * m;
          rightArm.rotation.z = 0.22;
        }
        if (reactionTimer <= 0) reactionMood = 'idle';
      } else {
        rightArm.rotation.z += (0.08 - rightArm.rotation.z) * Math.min(1, dt * 6);
        rightArm.rotation.x += (Math.sin(elapsed * 1.6) * 0.05 * m - rightArm.rotation.x) * Math.min(1, dt * 6);
        leftArm.rotation.x += (Math.sin(elapsed * 1.3 + 1) * 0.05 * m - leftArm.rotation.x) * Math.min(1, dt * 6);
      }
    },
    dispose(): void {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 3. Pip (ROAST-OS v2.0.1 — Cream-Enamel Tea-Caddy AI Bot with Amber Dial-Eye)
//    Batched cleanly: 7 draw calls total!
// ---------------------------------------------------------------------------

export interface PipRig {
  readonly root: THREE.Group;
  pingTarget(worldPos: THREE.Vector3): void;
  isPinging(): boolean;
  getWorldPosition(out: THREE.Vector3): THREE.Vector3;
  update(
    dtSec: number,
    marenPos: THREE.Vector3,
    marenYaw: number,
    reducedMotion: boolean,
    onPingSparkle?: (pos: THREE.Vector3) => void,
  ): void;
  dispose(): void;
}

export function createPipCharacter(textures: KitchenTextureLibrary): PipRig {
  const root = new THREE.Group();
  root.name = 'Pip';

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

  const enamelMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.ceramicGlaze,
      roughness: 0.3,
      metalness: 0.06,
    }),
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      metalness: 0.8,
      roughness: 0.26,
    }),
  );
  const eyeGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#F6BE45',
      map: textures.whitePixel,
      vertexColors: true,
      emissive: '#F5A623',
      emissiveIntensity: 0.75,
      roughness: 0.2,
    }),
  );
  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.pipNameplate,
      vertexColors: true,
      roughness: 0.52,
    }),
  );

  const hoverGroup = new THREE.Group();
  root.add(hoverGroup);

  // Hexagonal cream-enamel caddy + eye pupil + chunky dark rubber wheels (1 draw call!)
  const caddyAndWheels = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.185, 0.205, 0.38, 6), [0, 0.31, 0], [0, Math.PI / 6, 0]), color: '#F5EBD6' },
        { geometry: transformGeometry(new THREE.CircleGeometry(0.026, 12), [0, 0.37, 0.184]), color: '#2B201A' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.075, 0.075, 0.048, 14), [-0.18, 0.075, 0], [0, 0, Math.PI / 2]), color: '#39332F' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.075, 0.075, 0.048, 14), [0.18, 0.075, 0], [0, 0, Math.PI / 2]), color: '#39332F' },
      ]),
    ),
    enamelMat,
  );
  caddyAndWheels.castShadow = true;
  hoverGroup.add(caddyAndWheels);

  // Brass bottom collar & recessed eye bezel (1 draw call)
  const brassTrim = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.21, 0.195, 0.045, 6), [0, 0.115, 0], [0, Math.PI / 6, 0]), color: '#E0AF4E' },
        { geometry: transformGeometry(new THREE.TorusGeometry(0.072, 0.016, 8, 18), [0, 0.37, 0.175]), color: '#E0AF4E' },
      ]),
    ),
    brassMat,
  );
  hoverGroup.add(brassTrim);

  // Glowing amber dial-eye (1 draw call)
  const eyeDial = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.CircleGeometry(0.064, 18))), eyeGlowMat);
  eyeDial.position.set(0, 0.37, 0.18);
  hoverGroup.add(eyeDial);

  // Expressive blinking/tilting brass eyelid (1 draw call)
  const eyelid = new THREE.Mesh(
    trackGeo(mergeColoredGeometries([{ geometry: new THREE.BoxGeometry(0.145, 0.045, 0.022), color: '#E0AF4E' }])),
    brassMat,
  );
  eyelid.position.set(0, 0.425, 0.185);
  hoverGroup.add(eyelid);

  // Crooked masking-tape chest strip reading "PIP" (1 draw call)
  const nameplate = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.PlaneGeometry(0.19, 0.095))), plateMat);
  nameplate.position.set(0, 0.21, 0.182);
  hoverGroup.add(nameplate);

  // Chamfered brass lid (1 draw call) + bobbing springy copper antenna (1 draw call)
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 0.51, 0);
  hoverGroup.add(lidGroup);

  const lidMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.165, 0.202, 0.065, 6), [0, 0, 0], [0, Math.PI / 6, 0]), color: '#E0AF4E' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.036, 10, 8), [0, 0.052, 0]), color: '#D47D4A' },
      ]),
    ),
    brassMat,
  );
  lidGroup.add(lidMesh);

  const antennaGroup = new THREE.Group();
  antennaGroup.position.set(0, 0.06, -0.02);
  lidGroup.add(antennaGroup);

  const antennaMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.009, 0.012, 0.18, 8), [0, 0.09, 0]), color: '#D47D4A' },
        { geometry: transformGeometry(new THREE.SphereGeometry(0.026, 10, 8), [0, 0.19, 0]), color: '#FFE066' },
      ]),
    ),
    brassMat,
  );
  antennaGroup.add(antennaMesh);

  let elapsed = 0;
  let pingTimer = 0;
  let pingSparkleAccum = 0;
  let blinkTimer = 2.6;
  const pingGoal = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();
  const _delta = new THREE.Vector3();
  const _worldPos = new THREE.Vector3();

  return {
    root,
    pingTarget(worldPos: THREE.Vector3): void {
      pingGoal.copy(worldPos);
      pingTimer = 4.2;
      pingSparkleAccum = 0;
    },
    isPinging(): boolean {
      return pingTimer > 0;
    },
    getWorldPosition(out: THREE.Vector3): THREE.Vector3 {
      return root.getWorldPosition(out);
    },
    update(dtSec, marenPos, marenYaw, reducedMotion, onPingSparkle): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      if (pingTimer > 0) {
        pingTimer = Math.max(0, pingTimer - dt);
        desiredPos.set(
          Math.max(-3.6, Math.min(3.6, pingGoal.x)),
          0,
          Math.max(-2.7, Math.min(2.9, pingGoal.z)),
        );
        _delta.subVectors(marenPos, desiredPos);
        _delta.y = 0;
        if (_delta.lengthSq() > 0.01) {
          _delta.normalize();
          desiredPos.addScaledVector(_delta, 0.52);
        }

        root.position.x += (desiredPos.x - root.position.x) * Math.min(1, dt * 5.2);
        root.position.z += (desiredPos.z - root.position.z) * Math.min(1, dt * 5.2);

        const lookAngle = Math.atan2(pingGoal.x - root.position.x, pingGoal.z - root.position.z);
        root.rotation.y = lerpAngle(root.rotation.y, lookAngle, Math.min(1, dt * 8));

        eyeGlowMat.emissiveIntensity = 1.45 + Math.sin(elapsed * 12) * 0.35;
        lidGroup.rotation.z = Math.sin(elapsed * 10) * 0.14 * m;
        hoverGroup.position.y = Math.max(0.05, Math.min(0.65, pingGoal.y - 0.35)) + Math.sin(elapsed * 7) * 0.06 * m;

        if (onPingSparkle) {
          pingSparkleAccum += dt * 10;
          while (pingSparkleAccum >= 1) {
            pingSparkleAccum -= 1;
            _worldPos.set(root.position.x, root.position.y + hoverGroup.position.y + 0.55, root.position.z);
            onPingSparkle(_worldPos);
          }
        }
      } else {
        const sideAngle = marenYaw - Math.PI * 0.65;
        desiredPos.set(
          Math.max(-3.6, Math.min(3.6, marenPos.x + Math.sin(sideAngle) * 1.18)),
          0,
          Math.max(-2.7, Math.min(2.9, marenPos.z + Math.cos(sideAngle) * 1.18)),
        );
        root.position.x += (desiredPos.x - root.position.x) * Math.min(1, dt * 3.0);
        root.position.z += (desiredPos.z - root.position.z) * Math.min(1, dt * 3.0);

        const faceAngle = Math.atan2(marenPos.x - root.position.x, marenPos.z - root.position.z);
        root.rotation.y = lerpAngle(root.rotation.y, faceAngle, Math.min(1, dt * 5));

        eyeGlowMat.emissiveIntensity = 0.75;
        lidGroup.rotation.z = Math.sin(elapsed * 2.1) * 0.04 * m;
        hoverGroup.position.y = 0.04 + Math.sin(elapsed * 3.2) * 0.032 * m;
      }

      blinkTimer -= dt;
      if (blinkTimer <= 0) {
        blinkTimer = 3.4 + Math.random() * 2.5;
      }
      const blinking = blinkTimer > 3.25;
      eyelid.position.y = blinking ? 0.375 : 0.422;
      eyelid.rotation.z = pingTimer > 0 ? 0.0 : -0.06;
      antennaGroup.rotation.z = Math.sin(elapsed * 5.8) * 0.14 * m;
      antennaGroup.rotation.x = Math.cos(elapsed * 4.7) * 0.09 * m;
    },
    dispose(): void {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Tea Tray Set: Her Mint-Green Bee Mug & His Tall Striped Tin Tankard
//    (Driven directly from PERSONAL_DETAILS in src/data/personal.ts!)
//    Batched cleanly: 5 draw calls total (tray+biscuit + 2 mugs x 2 meshes)!
// ---------------------------------------------------------------------------

export interface TeaTrayRig {
  readonly root: THREE.Group;
  setWrongCupServed(wrongCupServed: boolean): void;
  playSwapAnimation(onMidAirClink?: (clinkWorldPos: THREE.Vector3) => void): void;
  getMugSteamAnchors(herTopOut: THREE.Vector3, hisTopOut: THREE.Vector3): void;
  update(dtSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

export function createTeaTraySet(textures: KitchenTextureLibrary): TeaTrayRig {
  const root = new THREE.Group();
  root.name = 'KitchenTeaTray';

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

  // Turned beechwood tray + rim + cream biscuit saucer + biscuit merged into 1 draw call!
  const trayMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.56,
    }),
  );
  const trayMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        {
          geometry: transformGeometry(new THREE.CylinderGeometry(0.32, 0.29, 0.024, 24), [0, 0.012, 0], [0, 0, 0], [1.25, 1, 0.85]),
          color: '#C78F53',
        },
        {
          geometry: transformGeometry(new THREE.TorusGeometry(0.305, 0.015, 8, 24), [0, 0.028, 0], [Math.PI / 2, 0, 0], [1.25, 0.85, 1]),
          color: '#B67D42',
        },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.085, 0.06, 0.016, 16), [0, 0.032, -0.11]), color: '#FFF8EA' },
        { geometry: transformGeometry(new THREE.CylinderGeometry(0.044, 0.044, 0.015, 12), [0, 0.046, -0.11]), color: '#D7A362' },
      ]),
    ),
    trayMat,
  );
  trayMesh.castShadow = true;
  trayMesh.receiveShadow = true;
  root.add(trayMesh);

  // Scale tabletop mugs up by 1.75x in diorama space so Her Mint-Green Bee Mug
  // and His Tall Striped Tin Tankard are INSTANTLY unmistakable from across the kitchen!
  const DIORAMA_CUP_SCALE = 1.75;

  const herMug = buildPersonalCupMesh(PERSONAL_DETAILS.herCup, textures, DIORAMA_CUP_SCALE, trackGeo, trackMat);
  const hisMug = buildPersonalCupMesh(PERSONAL_DETAILS.hisCup, textures, DIORAMA_CUP_SCALE, trackGeo, trackMat);
  root.add(herMug.group, hisMug.group);

  const marenSeat = new THREE.Vector3(-0.185, 0.026, 0.04);
  const bramSeat = new THREE.Vector3(0.185, 0.026, 0.04);

  let wrongCupServed = true;
  let swapAnimating = false;
  let swapProgress = 0;
  let clinkFired = false;
  let clinkCallback: ((pos: THREE.Vector3) => void) | undefined;
  const _clinkPos = new THREE.Vector3();

  const applyRestingPositions = (): void => {
    if (wrongCupServed) {
      hisMug.group.position.copy(marenSeat);
      herMug.group.position.copy(bramSeat);
    } else {
      herMug.group.position.copy(marenSeat);
      hisMug.group.position.copy(bramSeat);
    }
    herMug.group.rotation.set(0, 0, 0);
    hisMug.group.rotation.set(0, 0, 0);
  };

  applyRestingPositions();

  return {
    root,
    setWrongCupServed(isWrong: boolean): void {
      wrongCupServed = isWrong;
      swapAnimating = false;
      applyRestingPositions();
    },
    playSwapAnimation(onMidAirClink): void {
      swapAnimating = true;
      swapProgress = 0;
      clinkFired = false;
      clinkCallback = onMidAirClink;
      wrongCupServed = false;
    },
    getMugSteamAnchors(herTopOut: THREE.Vector3, hisTopOut: THREE.Vector3): void {
      root.updateWorldMatrix(true, true);
      herMug.steamAnchor.getWorldPosition(herTopOut);
      hisMug.steamAnchor.getWorldPosition(hisTopOut);
    },
    update(dtSec: number, reducedMotion: boolean): void {
      if (!swapAnimating) return;

      const duration = reducedMotion ? 0.55 : 1.4;
      swapProgress = Math.min(1, swapProgress + Math.min(dtSec, 0.05) / duration);
      const t = swapProgress;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

      const lift = Math.sin(t * Math.PI) * (reducedMotion ? 0.14 : 0.28);
      const zCurve = Math.sin(t * Math.PI) * 0.095;

      herMug.group.position.lerpVectors(bramSeat, marenSeat, ease);
      herMug.group.position.y += lift;
      herMug.group.position.z += zCurve;

      hisMug.group.position.lerpVectors(marenSeat, bramSeat, ease);
      hisMug.group.position.y += lift;
      hisMug.group.position.z -= zCurve;

      const clinkTilt = Math.exp(-Math.pow((t - 0.5) * 7.5, 2)) * 0.28;
      herMug.group.rotation.z = clinkTilt;
      hisMug.group.rotation.z = -clinkTilt;

      if (!clinkFired && t >= 0.48) {
        clinkFired = true;
        if (clinkCallback) {
          root.updateWorldMatrix(true, false);
          _clinkPos.set(0, 0.28, 0.04).applyMatrix4(root.matrixWorld);
          clinkCallback(_clinkPos);
        }
      }

      if (swapProgress >= 1) {
        swapAnimating = false;
        applyRestingPositions();
      }
    },
    dispose(): void {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

function buildPersonalCupMesh(
  spec: CupPersonalSpec,
  textures: KitchenTextureLibrary,
  scale: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): { group: THREE.Group; steamAnchor: THREE.Object3D } {
  const group = new THREE.Group();
  const v = spec.visual;
  const r = v.radiusM * scale;
  const h = v.heightM * scale;

  const cupTex = textures.createPersonalCupTexture(spec);
  const bodyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: cupTex,
      vertexColors: true,
      roughness: v.roughness,
      metalness: v.metalness,
    }),
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: v.roughness,
      metalness: v.metalness,
    }),
  );

  // Sculpted outer glazed cup body with custom painted bumblebee / crooked-rocket wrap texture (1 draw call)
  const profile =
    v.silhouette === 'stout-ceramic' || v.silhouette === 'chunky-stoneware'
      ? [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(r * 0.84, 0.0),
          new THREE.Vector2(r * 1.04, h * 0.34),
          new THREE.Vector2(r * 1.02, h * 0.78),
          new THREE.Vector2(r * 0.98, h),
        ]
      : [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(r * 0.94, 0.0),
          new THREE.Vector2(r * 0.98, h * 0.2),
          new THREE.Vector2(r * 1.0, h * 0.94),
          new THREE.Vector2(r * 1.04, h),
        ];

  const body = new THREE.Mesh(trackGeo(ensureVertexColors(new THREE.LatheGeometry(profile, 26))), bodyMat);
  // Orient front motif (u = 0.5: yellow bumblebee / crooked rocket) squarely toward +Z kitchen camera!
  body.rotation.y = Math.PI;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Distinct rim + handle + hot tea surface merged into 1 draw call per mug!
  const handleGeo =
    v.handleStyle === 'boxy-metal'
      ? new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3(
            [
              new THREE.Vector3(r * 0.92, h * 0.78, 0),
              new THREE.Vector3(r * 1.56, h * 0.78, 0),
              new THREE.Vector3(r * 1.56, h * 0.24, 0),
              new THREE.Vector3(r * 0.92, h * 0.24, 0),
            ],
            false,
            'catmullrom',
            0.12,
          ),
          14,
          r * 0.14,
          8,
          false,
        )
      : transformGeometry(
          new THREE.TorusGeometry(h * 0.3, r * 0.18, 10, 18, Math.PI * 1.15),
          [r * 0.92, h * 0.52, 0],
          [0, 0, -Math.PI * 0.57],
        );

  const trimMesh = new THREE.Mesh(
    trackGeo(
      mergeColoredGeometries([
        {
          geometry: transformGeometry(new THREE.TorusGeometry(r * 0.98, r * 0.095, 8, 22), [0, h, 0], [Math.PI / 2, 0, 0]),
          color: v.rimHex,
        },
        {
          geometry: transformGeometry(new THREE.CircleGeometry(r * 0.9, 18), [0, h * 0.88, 0], [-Math.PI / 2, 0, 0]),
          color: '#9C5426',
        },
        { geometry: handleGeo, color: v.primaryHex },
      ]),
    ),
    trimMat,
  );
  group.add(trimMesh);

  const steamAnchor = new THREE.Object3D();
  steamAnchor.position.set(0, h + 0.03, 0);
  group.add(steamAnchor);

  return { group, steamAnchor };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

// ---------------------------------------------------------------------------
// 5. Barnaby the Woolly Lamb (Gravy Puffball -> Sweet Rescued Farm Lamb!)
//    Uses unified OpaquePBR signature: only 3 draw calls, 0 new shader programs!
// ---------------------------------------------------------------------------

export interface BarnabyRig {
  readonly root: THREE.Group;
  readonly hitMesh: THREE.Mesh;
  syncState(washProgress: number, rescued: boolean): void;
  triggerPetReaction(): void;
  getWorldPosition(out: THREE.Vector3): THREE.Vector3;
  update(
    dtSec: number,
    marenPos: THREE.Vector3,
    reducedMotion: boolean,
    onRescueBurst?: (pos: THREE.Vector3) => void,
  ): void;
  dispose(): void;
}

/**
 * Handmade toy Gravy Puffball -> Barnaby the Woolly Lamb!
 * Starts near the porch coated in glossy roasted-caramel gravy; spraying lifts
 * the gravy shell into suds until he spins dry in a joyous sparkle burst, trots
 * happily to the sunny lamb meadow, and bounces with hearts when petted!
 */
export function createBarnabyCharacter(textures: KitchenTextureLibrary): BarnabyRig {
  const root = new THREE.Group();
  root.name = 'Barnaby';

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

  // Unified OpaquePBR materials (map + vertexColors -> 0 extra WebGL shader programs!)
  const woolMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const gravyMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.whitePixel,
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.04,
    }),
  );

  const animGroup = new THREE.Group();
  root.add(animGroup);

  // Fluffy cream-wool sculpted Barnaby (body puffs + charcoal head/ears/legs + sage collar + curled tail = 1 draw call!)
  const lambParts: ColoredGeoPart[] = [
    // Plump cloudy wool torso puffs
    { geometry: transformGeometry(new THREE.SphereGeometry(0.28, 16, 14), [0, 0.36, 0], [0, 0, 0], [1.05, 0.92, 1.24]), color: '#FFF8EC' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 12, 10), [-0.15, 0.42, 0.08]), color: '#FFF4E2' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.18, 12, 10), [0.15, 0.42, 0.08]), color: '#FFF4E2' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.17, 12, 10), [0, 0.48, -0.14]), color: '#FFF8EC' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 10, 8), [0, 0.4, -0.34]), color: '#FFF8EC' }, // Fluffy tail!
    // Sage ribbon collar
    { geometry: transformGeometry(new THREE.TorusGeometry(0.14, 0.028, 8, 16), [0, 0.42, 0.24], [0.45, 0, 0]), color: '#7DA88B' },
    // Sweet warm-charcoal lamb face, floppy ears, rosy nose & shiny eyes
    { geometry: transformGeometry(new THREE.SphereGeometry(0.155, 16, 14), [0, 0.47, 0.35], [0, 0, 0], [0.95, 0.95, 1.1]), color: '#473D36' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.11, 12, 10), [0, 0.59, 0.31], [0, 0, 0], [1.1, 0.65, 1.0]), color: '#FFF8EC' }, // Woolly fringe!
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.042, 0.11, 6, 8), [-0.16, 0.47, 0.32], [0, 0, 0.85]), color: '#473D36' },
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.042, 0.11, 6, 8), [0.16, 0.47, 0.32], [0, 0, -0.85]), color: '#473D36' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 8), [-0.055, 0.5, 0.48]), color: '#FFF8EC' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.022, 8, 8), [0.055, 0.5, 0.48]), color: '#FFF8EC' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.013, 8, 8), [-0.056, 0.5, 0.498]), color: '#1F1814' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.013, 8, 8), [0.056, 0.5, 0.498]), color: '#1F1814' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.026, 8, 8), [0, 0.43, 0.505], [0, 0, 0], [1.2, 0.8, 0.7]), color: '#E89B96' },
    // Four sturdy little hooves
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.14, 6, 8), [-0.14, 0.12, 0.16]), color: '#473D36' },
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.14, 6, 8), [0.14, 0.12, 0.16]), color: '#473D36' },
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.14, 6, 8), [-0.14, 0.12, -0.16]), color: '#473D36' },
    { geometry: transformGeometry(new THREE.CapsuleGeometry(0.048, 0.14, 6, 8), [0.14, 0.12, -0.16]), color: '#473D36' },
  ];
  const lambMesh = new THREE.Mesh(trackGeo(mergeColoredGeometries(lambParts)), woolMat);
  lambMesh.castShadow = true;
  lambMesh.receiveShadow = true;
  lambMesh.userData.creatureId = 'wool_lamb';
  animGroup.add(lambMesh);

  // Glossy caramel Gravy Puffball coat wrapping Barnaby while unwashed (shrinks/peels away smoothly as washProgress climbs!)
  const gravyParts: ColoredGeoPart[] = [
    { geometry: transformGeometry(new THREE.DodecahedronGeometry(0.35, 1), [0, 0.37, 0.02], [0, 0, 0], [1.05, 0.94, 1.2]), color: '#6E3B1E' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.2, 10, 8), [-0.19, 0.36, 0.16]), color: '#8A4E27' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.2, 10, 8), [0.19, 0.4, -0.12]), color: '#5E3219' },
    { geometry: transformGeometry(new THREE.SphereGeometry(0.17, 10, 8), [0.02, 0.52, -0.05]), color: '#7D4522' },
  ];
  const gravyCoat = new THREE.Mesh(trackGeo(mergeColoredGeometries(gravyParts)), gravyMat);
  gravyCoat.userData.creatureId = 'wool_lamb';
  animGroup.add(gravyCoat);

  const porchAnchor = new THREE.Vector3(-1.85, 0, -1.65);
  const meadowAnchor = new THREE.Vector3(-5.15, 0, 2.35);
  root.position.copy(porchAnchor);

  let washProgress = 0;
  let rescued = false;
  let spinDryTimer = 0;
  let petBounceTimer = 0;
  let elapsed = 0;
  let pendingRescueBurst = false;
  const _worldPos = new THREE.Vector3();

  return {
    root,
    hitMesh: lambMesh,
    syncState(nextWashProgress: number, nextRescued: boolean): void {
      const clamped = Math.max(0, Math.min(1, nextWashProgress));
      if (!rescued && nextRescued) {
        spinDryTimer = 1.25;
        pendingRescueBurst = true;
      }
      washProgress = nextRescued ? 1 : clamped;
      rescued = nextRescued;
      if (rescued) {
        gravyCoat.visible = false;
      } else {
        gravyCoat.visible = true;
        const coatScale = Math.max(0.25, 1.06 - washProgress * 0.65);
        gravyCoat.scale.set(coatScale, coatScale, coatScale);
      }
    },
    triggerPetReaction(): void {
      petBounceTimer = 0.95;
    },
    getWorldPosition(out: THREE.Vector3): THREE.Vector3 {
      return root.getWorldPosition(out);
    },
    update(dtSec, marenPos, reducedMotion, onRescueBurst): void {
      const dt = Math.min(dtSec, 0.05);
      elapsed += dt;
      const m = reducedMotion ? 0.3 : 1.0;

      if (pendingRescueBurst && onRescueBurst) {
        pendingRescueBurst = false;
        root.getWorldPosition(_worldPos);
        _worldPos.y += 0.45;
        onRescueBurst(_worldPos);
      }

      if (spinDryTimer > 0) {
        // Joyful cartoon soap-tornado shake-dry celebration!
        spinDryTimer = Math.max(0, spinDryTimer - dt);
        const p = 1 - spinDryTimer / 1.25;
        animGroup.rotation.y = p * Math.PI * 6 * m;
        animGroup.position.y = Math.sin(p * Math.PI) * 0.38 * m;
        return;
      }

      animGroup.rotation.y = 0;

      if (!rescued) {
        // Wobbly playful Gravy Puffball bouncing near the cottage garden!
        const hop = Math.abs(Math.sin(elapsed * 3.1)) * 0.1 * m;
        animGroup.position.y = hop;
        gravyCoat.rotation.z = Math.sin(elapsed * 5.2) * 0.08 * m;
        const toMarenYaw = Math.atan2(marenPos.x - root.position.x, marenPos.z - root.position.z);
        root.rotation.y = lerpAngle(root.rotation.y, toMarenYaw, Math.min(1, dt * 4));
      } else {
        // Rescued Barnaby trots happily to the sunny Lamb Meadow and plays!
        const wanderX = meadowAnchor.x + Math.sin(elapsed * 0.55) * 1.15;
        const wanderZ = meadowAnchor.z + Math.cos(elapsed * 0.42) * 0.85;
        const dx = wanderX - root.position.x;
        const dz = wanderZ - root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.08) {
          const speed = Math.min(2.2, dist * 1.6);
          root.position.x += (dx / dist) * speed * dt;
          root.position.z += (dz / dist) * speed * dt;
          const moveYaw = Math.atan2(dx, dz);
          root.rotation.y = lerpAngle(root.rotation.y, moveYaw, Math.min(1, dt * 5));
        }

        let hopY = Math.abs(Math.sin(elapsed * 4.2)) * 0.065 * m;
        if (petBounceTimer > 0) {
          petBounceTimer = Math.max(0, petBounceTimer - dt);
          const p = 1 - petBounceTimer / 0.95;
          hopY += Math.sin(p * Math.PI * 2) * (1 - p) * 0.34 * m;
          const faceMaren = Math.atan2(marenPos.x - root.position.x, marenPos.z - root.position.z);
          root.rotation.y = lerpAngle(root.rotation.y, faceMaren, Math.min(1, dt * 10));
        }
        animGroup.position.y = Math.max(0, hopY);
      }
    },
    dispose(): void {
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}

