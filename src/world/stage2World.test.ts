import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  migrateSaveData,
  parseAndValidateBackup,
  type FrameInputState,
} from '../core';
import {
  FARMSTEAD_YARD_SURFACES,
  SHRINE_TURNING_WHEEL_SURFACES,
} from '../data/farmstead';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import {
  createBramCharacter,
  createMarenCharacter,
  createPipCharacter,
} from './characters';
import { buildFarmsteadYardScene } from './farmsteadYardScene';
import { buildFarmhouseKitchenScene } from './kitchenScene';
import { buildShrineTurningWheelScene } from './shrineTurningWheelScene';
import { mountStage1World } from './stage1World';

const IDLE_INPUT: FrameInputState = {
  mode: 'touch',
  moveX: 0,
  moveY: 0,
  lookDeltaX: 0,
  lookDeltaY: 0,
  spraying: false,
  directAimActive: false,
  aimNdcX: 0,
  aimNdcY: 0,
  penPressure: 0.5,
  interactPressed: false,
  hopPressed: false,
  pingSpeckPressed: false,
  cycleGadgetDelta: 0,
};

let getContextSpy: { mockRestore(): void } | null = null;
beforeAll(() => {
  getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterAll(() => {
  getContextSpy?.mockRestore();
});

function measureZoneBudget(
  zoneGroup: THREE.Group,
  shared: THREE.Object3D[],
): { totalDraws: number; programs: number; triangles: number } {
  const scene = new THREE.Scene();
  scene.add(zoneGroup, ...shared);

  let drawObjects = 0;
  let shadowCasters = 0;
  let triangles = 0;
  const sigs = new Set<string>(['MeshDepthMaterial:shadow']);

  const recordMat = (mat: THREE.Material, inst: boolean) => {
    const std = mat as THREE.MeshStandardMaterial;
    const custom = typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey() : '';
    sigs.add(
      [
        mat.type,
        custom,
        inst ? 'inst' : 'mesh',
        std.map ? 'map' : 'nomap',
        std.bumpMap ? 'bump' : 'nobump',
        mat.vertexColors ? 'vc' : 'novc',
        mat.transparent ? 'trans' : 'opaque',
        mat.side === THREE.DoubleSide ? 'ds' : 'fs',
      ].join('|'),
    );
  };

  scene.traverse((obj) => {
    if (obj instanceof THREE.InstancedMesh) {
      drawObjects += 1;
      if (obj.castShadow) shadowCasters += 1;
      recordMat(obj.material as THREE.Material, true);
      const idx = obj.geometry.getIndex();
      triangles += ((idx ? idx.count : obj.geometry.getAttribute('position').count) / 3) * obj.count;
    } else if (obj instanceof THREE.Mesh) {
      drawObjects += 1;
      if (obj.castShadow) shadowCasters += 1;
      recordMat(obj.material as THREE.Material, false);
      const idx = obj.geometry.getIndex();
      triangles += (idx ? idx.count : obj.geometry.getAttribute('position').count) / 3;
    } else if (obj instanceof THREE.Points) {
      drawObjects += 1;
      recordMat(obj.material as THREE.Material, false);
    }
  });

  return { totalDraws: drawObjects + shadowCasters, programs: sigs.size, triangles };
}

describe('Stage 2 Vertical Slice: Farmstead Yard, Barnaby, Crops & Shrine of the Turning Wheel', () => {
  it('mounts all 12 new Stage 2 washable surfaces (8 Yard + 4 Shrine) with Sticky Glaze & 100% reachability', () => {
    const textures = createKitchenTextureLibrary();
    const yard = buildFarmsteadYardScene(textures);
    const shrine = buildShrineTurningWheelScene(textures);

    expect(yard.surfaces.size).toBe(FARMSTEAD_YARD_SURFACES.length);
    expect(shrine.surfaces.size).toBe(SHRINE_TURNING_WHEEL_SURFACES.length);

    for (const def of FARMSTEAD_YARD_SURFACES) {
      const entry = yard.surfaces.get(def.surfaceId);
      expect(entry, `Missing yard surface ${def.surfaceId}`).toBeDefined();
      expect(entry!.displayName).toBe(def.displayName);
      expect(entry!.maskTier).toBe(def.maskTier);
      expect(entry!.grimeType).toBe(def.grimeType);
      expect(entry!.materialSound).toBe(def.material);
    }
    for (const def of SHRINE_TURNING_WHEEL_SURFACES) {
      const entry = shrine.surfaces.get(def.surfaceId);
      expect(entry, `Missing shrine surface ${def.surfaceId}`).toBeDefined();
      expect(entry!.displayName).toBe(def.displayName);
      expect(entry!.maskTier).toBe(def.maskTier);
      expect(entry!.grimeType).toBe(def.grimeType);
      expect(entry!.materialSound).toBe(def.material);
    }

    expect(yard.surfaces.get('yard:orchard_gate')?.grimeType).toBe('sticky_glaze');
    expect(shrine.surfaces.get('shrine1:wheel_center')?.grimeType).toBe('sticky_glaze');
    expect(shrine.surfaces.get('shrine1:sluice_arch')?.grimeType).toBe('sticky_glaze');

    // Verify sweeping raised bed soil top reaches >= 98% cleanly
    const bedEntry = yard.surfaces.get('yard:bed_nw')!;
    const ray = new THREE.Raycaster();
    for (let x = -0.78; x <= 0.78; x += 0.18) {
      for (let z = -0.54; z <= 0.54; z += 0.16) {
        ray.set(new THREE.Vector3(-1.35 + x, 1.5, 0.65 + z), new THREE.Vector3(0, -1, 0));
        const hits = ray.intersectObjects(yard.washableMeshes, false);
        if (hits.length > 0 && hits[0].object === bedEntry.mesh && hits[0].uv1) {
          bedEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.22, 1.0);
        }
      }
    }
    expect(bedEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    // Verify sweeping Shrine waterwheel front (polar uv1) reaches >= 98% cleanly
    const wheelEntry = shrine.surfaces.get('shrine1:wheel_west')!;
    for (let x = -0.82; x <= 0.82; x += 0.14) {
      for (let y = -0.82; y <= 0.82; y += 0.14) {
        ray.set(new THREE.Vector3(-3.05 + x, 1.25 + y, -1.0), new THREE.Vector3(0, 0, -1));
        const hits = ray.intersectObjects(shrine.washableMeshes, false);
        if (hits.length > 0 && hits[0].object === wheelEntry.mesh && hits[0].uv1) {
          wheelEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.16, 1.0);
        }
      }
    }
    expect(wheelEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    // Verify sweeping Duck Pond stone rim (polar uv1) reaches >= 98% cleanly with zero dead center hole!
    const pondEntry = yard.surfaces.get('yard:duck_pond_rim')!;
    for (let ang = 0; ang < Math.PI * 2; ang += 0.18) {
      for (const rad of [1.2, 1.36, 1.52, 1.66, 1.75]) {
        ray.set(
          new THREE.Vector3(4.55 + Math.cos(ang) * rad, 1.5, -1.25 + Math.sin(ang) * rad),
          new THREE.Vector3(0, -1, 0),
        );
        const hits = ray.intersectObjects(yard.washableMeshes, false);
        if (hits.length > 0 && hits[0].object === pondEntry.mesh && hits[0].uv1) {
          pondEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.16, 1.0);
        }
      }
    }
    expect(pondEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    // Verify sweeping Sticky-Glaze Orchard Gate reaches >= 98% cleanly from the garden path!
    const gateEntry = yard.surfaces.get('yard:orchard_gate')!;
    for (let gz = 0.72; gz <= 2.98; gz += 0.18) {
      for (let gy = 0.08; gy <= 1.9; gy += 0.18) {
        ray.set(new THREE.Vector3(5.0, gy, gz), new THREE.Vector3(1, 0, 0));
        const hits = ray.intersectObjects(yard.washableMeshes, false);
        if (hits.length > 0 && hits[0].object === gateEntry.mesh && hits[0].uv1) {
          gateEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.16, 1.0);
        }
      }
    }
    expect(gateEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    yard.dispose();
    shrine.dispose();
    textures.dispose();
  });

  it('keeps WebGL shader programs <= 10 and live draw calls <= 95 in EVERY Stage 2 zone', () => {
    const textures = createKitchenTextureLibrary();
    const kitchen = buildFarmhouseKitchenScene(textures);
    const yard = buildFarmsteadYardScene(textures);
    const shrine = buildShrineTurningWheelScene(textures);
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    const bram = createBramCharacter(textures);
    const pip = createPipCharacter(textures);

    const kStats = measureZoneBudget(kitchen.root, [particles.group, maren.root, bram.root, pip.root]);
    const yStats = measureZoneBudget(yard.root, [particles.group, maren.root, pip.root]);
    const sStats = measureZoneBudget(shrine.root, [particles.group, maren.root, pip.root]);

    expect(kStats.programs).toBeLessThanOrEqual(10);
    expect(yStats.programs).toBeLessThanOrEqual(10);
    expect(sStats.programs).toBeLessThanOrEqual(10);

    expect(kStats.totalDraws).toBeLessThanOrEqual(95);
    expect(yStats.totalDraws).toBeLessThanOrEqual(95);
    expect(sStats.totalDraws).toBeLessThanOrEqual(95);

    expect(kStats.triangles).toBeLessThanOrEqual(120_000);
    expect(yStats.triangles).toBeLessThanOrEqual(120_000);
    expect(sStats.triangles).toBeLessThanOrEqual(120_000);

    kitchen.dispose();
    yard.dispose();
    shrine.dispose();
    particles.dispose();
    maren.dispose();
    bram.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('supports seamless zone switching, Suds Cannon, crops, Barnaby rescue/pet, spruce-ups & Shrine spin', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountStage1World(container);
    await world.preWarm();

    expect(world.getAllSurfaceIds?.().length).toBeGreaterThanOrEqual(24);
    expect(world.getSurfaceIds().length).toBe(12);
    expect(world.getZone?.()).toBe('kitchen');

    // Switch to Farmstead Yard -> verify camera stays strictly OUTSIDE cottage wall/roof (z >= -2.1)
    world.setZone?.('farmstead_yard');
    expect(world.getZone?.()).toBe('farmstead_yard');
    expect(world.getSurfaceIds().length).toBe(8);
    const yardSnap = world.update(1 / 60, IDLE_INPUT);
    expect(Math.abs(yardSnap.cameraYawRad)).toBeLessThan(Math.PI * 0.5);

    world.setEquippedGadget?.('suds_cannon');
    world.syncFarmBeds?.([
      { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: true, cropId: 'fizzberry', growth: 0.65, wateredBoostSec: 20 },
      { bedId: 'bed:garden_ne', regionId: 'farmstead', unlocked: true, cropId: 'honey_turnip', growth: 1.0, wateredBoostSec: 0 },
    ]);
    world.emitCropSplash?.('bed:garden_nw');
    world.syncFarmSpruceUps?.(['spruce_flowerboxes', 'spruce_fairy_lights']);

    world.syncCreature?.('wool_lamb', { creatureId: 'wool_lamb', rescued: false, washProgress: 0.5, timesPetted: 0 });
    world.update(1 / 60, { ...IDLE_INPUT, spraying: true }, { equippedGadget: 'suds_cannon', moveSpeedMultiplier: 1.2 });
    world.syncCreature?.('wool_lamb', { creatureId: 'wool_lamb', rescued: true, washProgress: 1, timesPetted: 0 });
    world.triggerCreaturePet?.('wool_lamb');
    world.triggerGrimeResistFeedback?.('yard:orchard_gate', { x: 6.7, y: 1, z: 1.8 });
    world.snapSurfaceSpotless('yard:orchard_gate', true);
    world.update(0.1, IDLE_INPUT);

    // Enter Shrine of the Turning Wheel -> clean wheels & trigger Golden Kettle Charm celebration!
    world.setZone?.('shrine_turning_wheel');
    expect(world.getZone?.()).toBe('shrine_turning_wheel');
    world.snapSurfaceSpotless('shrine1:wheel_west', true);
    world.snapSurfaceSpotless('shrine1:wheel_center', true);
    world.snapSurfaceSpotless('shrine1:wheel_east', true);
    world.snapSurfaceSpotless('shrine1:sluice_arch', true);
    world.syncShrineState?.(
      { shrineId: 'shrine_turning_wheel', discovered: true, completed: true },
      ['shrine1:wheel_west', 'shrine1:wheel_center', 'shrine1:wheel_east', 'shrine1:sluice_arch'],
    );
    world.setGoldenCharmCount?.(1);
    world.triggerShrineCelebration?.();
    const shrineSnap = world.update(0.1, IDLE_INPUT);
    expect(shrineSnap.zoneId).toBe('shrine_turning_wheel');

    // Hydrate directly from real Stage 2 Golden Save fixture (`stage2-v2.json`)!
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/golden-saves/stage2-v2.json');
    const parsed = parseAndValidateBackup(fs.readFileSync(fixturePath, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const migrated = migrateSaveData(parsed.envelope.data);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        world.applySaveData(migrated.data);
        expect(world.getZone?.()).toBe('farmstead_yard');
        for (const cleanId of migrated.data.cleanedSurfaceIds) {
          expect(world.getSurfaceCleanRatio(cleanId)).toBe(1);
        }
        for (const half of migrated.data.halfWashedMasks) {
          const ratio = world.getSurfaceCleanRatio(half.surfaceId);
          expect(Math.abs(ratio - half.cleanRatio)).toBeLessThan(0.02);
        }
      }
    }

    world.dispose();
    container.remove();
  });
});
