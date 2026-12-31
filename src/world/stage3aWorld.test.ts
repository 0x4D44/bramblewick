// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrateSaveData, parseAndValidateBackup } from '../core';
import { SURFACE_MASK_DIMENSIONS, type FrameInputState } from '../core/types';
import {
  SHRINE_FOAM_BRIDGE_SURFACES,
  SHRINE_THREE_KETTLES_SURFACES,
  SUNMALLOW_ORCHARD_SURFACES,
} from '../data/orchard';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import { createMarenCharacter, createPipCharacter } from './characters';
import { buildShrineFoamBridgeScene } from './shrineFoamBridgeScene';
import { buildShrineThreeKettlesScene } from './shrineThreeKettlesScene';
import { mountBramblewickWorld } from './stage1World';
import { buildSunmallowOrchardScene } from './sunmallowOrchardScene';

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

const EXPECTED_SHRINE2_IDS = [
  'shrine2:buoy_west',
  'shrine2:buoy_east',
  'shrine2:foam_chimes',
];

const EXPECTED_SHRINE3_IDS = [
  'shrine3:kettle_low',
  'shrine3:kettle_mid',
  'shrine3:kettle_high',
];

function computeWashUvReachability(mesh: THREE.Mesh, res: number): number {
  const geo = mesh.geometry;
  const uv = geo.getAttribute('uv1') ?? geo.getAttribute('uv');
  if (!uv) return 0;

  const covered = new Uint8Array(res * res);
  const index = geo.getIndex();
  const triCount = index ? Math.floor(index.count / 3) : Math.floor(uv.count / 3);

  const edge = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
    (px - ax) * (by - ay) - (py - ay) * (bx - ax);

  for (let t = 0; t < triCount; t += 1) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;

    const u0 = uv.getX(i0) * res;
    const v0 = uv.getY(i0) * res;
    const u1 = uv.getX(i1) * res;
    const v1 = uv.getY(i1) * res;
    const u2 = uv.getX(i2) * res;
    const v2 = uv.getY(i2) * res;

    const minX = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 1);
    const maxX = Math.min(res - 1, Math.ceil(Math.max(u0, u1, u2)) + 1);
    const minY = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 1);
    const maxY = Math.min(res - 1, Math.ceil(Math.max(v0, v1, v2)) + 1);

    const area = edge(u0, v0, u1, v1, u2, v2);
    if (Math.abs(area) < 1e-6) continue;

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = edge(u1, v1, u2, v2, px, py);
        const w1 = edge(u2, v2, u0, v0, px, py);
        const w2 = edge(u0, v0, u1, v1, px, py);
        const inside =
          area > 0
            ? w0 >= -0.35 && w1 >= -0.35 && w2 >= -0.35
            : w0 <= 0.35 && w1 <= 0.35 && w2 <= 0.35;
        if (inside) {
          covered[y * res + x] = 1;
        }
      }
    }
  }

  let hits = 0;
  for (let i = 0; i < covered.length; i += 1) {
    if (covered[i]) hits += 1;
  }
  return hits / covered.length;
}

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
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return;
      cur = cur.parent;
    }
    if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
      drawObjects += 1;
      if (obj.castShadow) shadowCasters += 1;
      const m = obj as THREE.Mesh;
      const isInst = Boolean((obj as THREE.InstancedMesh).isInstancedMesh);
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if (mat) recordMat(mat, isInst);
      }
      if (m.geometry && m.isMesh) {
        const idx = m.geometry.getIndex();
        const pos = m.geometry.getAttribute('position');
        const baseTris = idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
        const count = isInst ? (obj as THREE.InstancedMesh).count : 1;
        triangles += baseTris * count;
      }
    }
  });

  return { totalDraws: drawObjects + shadowCasters, programs: sigs.size, triangles };
}

describe('Stage 3A Region 1: Sunmallow Orchard, Creatures #2-4, Curios & Shrines 2-3', () => {
  it('guarantees 100% matching IDs and >= 98% reachable wash UV coverage across all 16 Stage 3A surfaces', () => {
    const textures = createKitchenTextureLibrary();
    const orchard = buildSunmallowOrchardScene(textures);
    const shrine2 = buildShrineFoamBridgeScene(textures);
    const shrine3 = buildShrineThreeKettlesScene(textures);

    expect(Array.from(orchard.surfaces.keys())).toEqual(SUNMALLOW_ORCHARD_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(shrine2.surfaces.keys())).toEqual(SHRINE_FOAM_BRIDGE_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(shrine3.surfaces.keys())).toEqual(SHRINE_THREE_KETTLES_SURFACES.map((s) => s.surfaceId));

    for (const def of SUNMALLOW_ORCHARD_SURFACES) {
      const entry = orchard.surfaces.get(def.surfaceId)!;
      expect(entry.displayName).toBe(def.displayName);
      expect(entry.maskTier).toBe(def.maskTier);
      expect(entry.grimeType).toBe(def.grimeType);
    }
    for (const def of SHRINE_FOAM_BRIDGE_SURFACES) {
      const entry = shrine2.surfaces.get(def.surfaceId)!;
      expect(entry.displayName).toBe(def.displayName);
      expect(entry.maskTier).toBe(def.maskTier);
      expect(entry.grimeType).toBe(def.grimeType);
    }
    for (const def of SHRINE_THREE_KETTLES_SURFACES) {
      const entry = shrine3.surfaces.get(def.surfaceId)!;
      expect(entry.displayName).toBe(def.displayName);
      expect(entry.maskTier).toBe(def.maskTier);
      expect(entry.grimeType).toBe(def.grimeType);
    }

    const allEntries = [
      ...orchard.surfaces.values(),
      ...shrine2.surfaces.values(),
      ...shrine3.surfaces.values(),
    ];

    for (const entry of allEntries) {
      const reach = computeWashUvReachability(entry.mesh, SURFACE_MASK_DIMENSIONS[entry.maskTier]);
      expect(reach, `${entry.surfaceId} reachability`).toBeGreaterThanOrEqual(0.98);
    }

    orchard.dispose();
    shrine2.dispose();
    shrine3.dispose();
    textures.dispose();
  });

  it('keeps WebGL shader programs <= 10 and draw calls <= 95 in EVERY Stage 3A zone', () => {
    const textures = createKitchenTextureLibrary();
    const orchard = buildSunmallowOrchardScene(textures);
    const shrine2 = buildShrineFoamBridgeScene(textures);
    const shrine3 = buildShrineThreeKettlesScene(textures);
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    const pip = createPipCharacter(textures);

    const oStats = measureZoneBudget(orchard.root, [particles.group, maren.root, pip.root]);
    const s2Stats = measureZoneBudget(shrine2.root, [particles.group, maren.root, pip.root]);
    const s3Stats = measureZoneBudget(shrine3.root, [particles.group, maren.root, pip.root]);

    expect(oStats.programs, 'orchard programs').toBeLessThanOrEqual(10);
    expect(s2Stats.programs, 'shrine2 programs').toBeLessThanOrEqual(10);
    expect(s3Stats.programs, 'shrine3 programs').toBeLessThanOrEqual(10);

    expect(oStats.totalDraws, 'orchard draws').toBeLessThanOrEqual(95);
    expect(s2Stats.totalDraws, 'shrine2 draws').toBeLessThanOrEqual(95);
    expect(s3Stats.totalDraws, 'shrine3 draws').toBeLessThanOrEqual(95);

    expect(oStats.triangles, 'orchard tris').toBeLessThanOrEqual(120_000);
    expect(s2Stats.triangles, 'shrine2 tris').toBeLessThanOrEqual(120_000);
    expect(s3Stats.triangles, 'shrine3 tris').toBeLessThanOrEqual(120_000);

    orchard.dispose();
    shrine2.dispose();
    shrine3.dispose();
    particles.dispose();
    maren.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('drives Sunmallow Orchard camera safety, Cloud-Mint crops, Creatures #2-4 Orchard->Farm migration, Curio Tea-Shelf & Shrines 2-3', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountBramblewickWorld(container);
    await world.preWarm();

    expect(world.getAllSurfaceIds?.().length).toBeGreaterThanOrEqual(40);

    // 1. Switch to Sunmallow Orchard & verify open south framing + 10 active surfaces
    world.setZone?.('sunmallow_orchard');
    expect(world.getZone?.()).toBe('sunmallow_orchard');
    expect(world.getSurfaceIds().length).toBe(10);
    const orchardSnap = world.update(1 / 60, IDLE_INPUT);
    expect(Math.abs(orchardSnap.cameraYawRad)).toBeLessThan(Math.PI * 0.5);

    // 2. Plant Cloud-Mint in Orchard + Yard beds & emit splash
    world.syncFarmBeds?.([
      { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: true, cropId: 'cloud_mint', growth: 1, wateredBoostSec: 0 },
      { bedId: 'bed:orchard_west', regionId: 'sunmallow_orchard', unlocked: true, cropId: 'cloud_mint', growth: 0.65, wateredBoostSec: 12 },
      { bedId: 'bed:orchard_east', regionId: 'sunmallow_orchard', unlocked: true, cropId: 'fizzberry', growth: 1, wateredBoostSec: 0 },
    ]);
    world.emitCropSplash?.('bed:orchard_west');

    // 3. Creatures #2-4 exist in Orchard when grimy, then relocate to Farmstead Yard once rescued!
    expect(world.getCreatureWorldPosition?.('speckled_hen')).not.toBeNull();
    expect(world.getCreatureWorldPosition?.('hedge_piglet')).not.toBeNull();
    expect(world.getCreatureWorldPosition?.('orchard_bunny')).not.toBeNull();

    for (const cid of ['speckled_hen', 'hedge_piglet', 'orchard_bunny'] as const) {
      world.syncCreature?.(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
    }
    // Rescued animals leave Orchard and move home to Farmstead Yard!
    expect(world.getCreatureWorldPosition?.('speckled_hen')).toBeNull();
    world.setZone?.('farmstead_yard');
    expect(world.getCreatureWorldPosition?.('speckled_hen')).not.toBeNull();
    expect(world.getCreatureWorldPosition?.('hedge_piglet')).not.toBeNull();
    expect(world.getCreatureWorldPosition?.('orchard_bunny')).not.toBeNull();
    world.triggerCreaturePet?.('speckled_hen');
    world.update(1 / 60, IDLE_INPUT);

    // 4. Kitchen Curio Tea-Shelf, Mk III nozzle trim & 3 Golden Kettle Charms!
    world.setGadgetTier?.('brass_nozzle', 3);
    world.setGadgetTier?.('suds_cannon', 3);
    world.setGoldenCharmCount?.(3);
    world.syncCurioTeacups?.([
      'curio:orchard_blossom',
      'curio:orchard_honeycomb',
      'curio:orchard_lavender',
    ]);
    world.setZone?.('kitchen');
    world.update(1 / 60, IDLE_INPUT);

    // 5. Shrines 2 & 3 complete cleanly with celebration!
    world.setZone?.('shrine_foam_bridge');
    expect(world.getSurfaceIds().length).toBe(3);
    for (const id of EXPECTED_SHRINE2_IDS) world.snapSurfaceSpotless(id, true);
    world.triggerShrineCelebration?.();
    world.update(1 / 60, IDLE_INPUT);

    world.setZone?.('shrine_three_kettles');
    expect(world.getSurfaceIds().length).toBe(3);
    for (const id of EXPECTED_SHRINE3_IDS) world.snapSurfaceSpotless(id, true);
    world.triggerShrineCelebration?.();
    world.update(1 / 60, IDLE_INPUT);

    // 6. Hydrate directly from real Stage 3A Golden Save (`stage3a-v3.json`)!
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/golden-saves/stage3a-v3.json');
    const parsed = parseAndValidateBackup(fs.readFileSync(fixturePath, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const migrated = migrateSaveData(parsed.envelope.data);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        world.applySaveData(migrated.data);
        expect(world.getZone?.()).toBe('sunmallow_orchard');
        for (const cleanId of migrated.data.cleanedSurfaceIds) {
          expect(world.getSurfaceCleanRatio(cleanId), cleanId).toBe(1);
        }
        for (const half of migrated.data.halfWashedMasks) {
          const ratio = world.getSurfaceCleanRatio(half.surfaceId);
          expect(Math.abs(ratio - half.cleanRatio), half.surfaceId).toBeLessThan(0.02);
        }
      }
    }

    world.dispose();
    container.remove();
  });
});
