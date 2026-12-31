// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrateSaveData, parseAndValidateBackup } from '../core';
import { SURFACE_MASK_DIMENSIONS, type FrameInputState } from '../core/types';
import {
  PEBBLECOVE_HARBOUR_SURFACES,
  SHRINE_CRACKED_SHELL_SURFACES,
  SHRINE_HARBOUR_ROOFTOPS_SURFACES,
  SHRINE_SINGING_BELL_SURFACES,
} from '../data/harbour';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import { createMarenCharacter, createPipCharacter } from './characters';
import { buildPebblecoveHarbourScene } from './pebblecoveHarbourScene';
import { buildShrineCrackedShellScene } from './shrineCrackedShellScene';
import { buildShrineHarbourRooftopsScene } from './shrineHarbourRooftopsScene';
import { buildShrineSingingBellScene } from './shrineSingingBellScene';
import { mountBramblewickWorld } from './stage1World';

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

const EXPECTED_SHRINE4_IDS = ['shrine4:weight_west', 'shrine4:weight_east', 'shrine4:drawbridge_latch'];
const EXPECTED_SHRINE5_IDS = ['shrine5:chime_low', 'shrine5:chime_mid', 'shrine5:chime_high'];
const EXPECTED_SHRINE6_IDS = ['shrine6:tower_base', 'shrine6:tower_balcony', 'shrine6:brass_fogbell'];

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
        if (inside) covered[y * res + x] = 1;
      }
    }
  }

  let hits = 0;
  for (let i = 0; i < covered.length; i += 1) if (covered[i]) hits += 1;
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
      for (const mat of mats) if (mat) recordMat(mat, isInst);
      if (m.geometry && m.isMesh) {
        const idx = m.geometry.getIndex();
        const pos = m.geometry.getAttribute('position');
        const baseTris = idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
        triangles += baseTris * (isInst ? (obj as THREE.InstancedMesh).count : 1);
      }
    }
  });

  return { totalDraws: drawObjects + shadowCasters, programs: sigs.size, triangles };
}

describe('Stage 3B Region 2: Pebblecove Harbour, Pressure Lance, Kettle Hopper, Creatures #5-8 & Shrines 4-6', () => {
  it('guarantees 100% matching IDs and >= 98% reachable wash UV coverage across all 19 Stage 3B surfaces', () => {
    const textures = createKitchenTextureLibrary();
    const harbour = buildPebblecoveHarbourScene(textures);
    const s4 = buildShrineCrackedShellScene(textures);
    const s5 = buildShrineHarbourRooftopsScene(textures);
    const s6 = buildShrineSingingBellScene(textures);

    expect(Array.from(harbour.surfaces.keys())).toEqual(PEBBLECOVE_HARBOUR_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s4.surfaces.keys())).toEqual(SHRINE_CRACKED_SHELL_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s5.surfaces.keys())).toEqual(SHRINE_HARBOUR_ROOFTOPS_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s6.surfaces.keys())).toEqual(SHRINE_SINGING_BELL_SURFACES.map((s) => s.surfaceId));

    for (const [defs, map] of [
      [PEBBLECOVE_HARBOUR_SURFACES, harbour.surfaces],
      [SHRINE_CRACKED_SHELL_SURFACES, s4.surfaces],
      [SHRINE_HARBOUR_ROOFTOPS_SURFACES, s5.surfaces],
      [SHRINE_SINGING_BELL_SURFACES, s6.surfaces],
    ] as const) {
      for (const def of defs) {
        const entry = map.get(def.surfaceId)!;
        expect(entry.displayName).toBe(def.displayName);
        expect(entry.maskTier).toBe(def.maskTier);
        expect(entry.grimeType).toBe(def.grimeType);
      }
    }

    for (const entry of [
      ...harbour.surfaces.values(),
      ...s4.surfaces.values(),
      ...s5.surfaces.values(),
      ...s6.surfaces.values(),
    ]) {
      const reach = computeWashUvReachability(entry.mesh, SURFACE_MASK_DIMENSIONS[entry.maskTier]);
      expect(reach, `${entry.surfaceId} reachability`).toBeGreaterThanOrEqual(0.98);
    }

    harbour.dispose();
    s4.dispose();
    s5.dispose();
    s6.dispose();
    textures.dispose();
  });

  it('keeps WebGL shader programs <= 10 and draw calls <= 95 in EVERY Stage 3B zone', () => {
    const textures = createKitchenTextureLibrary();
    const harbour = buildPebblecoveHarbourScene(textures);
    const s4 = buildShrineCrackedShellScene(textures);
    const s5 = buildShrineHarbourRooftopsScene(textures);
    const s6 = buildShrineSingingBellScene(textures);
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    const pip = createPipCharacter(textures);

    for (const [label, root] of [
      ['pebblecove_harbour', harbour.root],
      ['shrine_cracked_shell', s4.root],
      ['shrine_harbour_rooftops', s5.root],
      ['shrine_singing_bell', s6.root],
    ] as const) {
      const stats = measureZoneBudget(root, [particles.group, maren.root, pip.root]);
      expect(stats.programs, `${label} programs`).toBeLessThanOrEqual(10);
      expect(stats.totalDraws, `${label} draws`).toBeLessThanOrEqual(95);
      expect(stats.triangles, `${label} tris`).toBeLessThanOrEqual(120_000);
    }

    harbour.dispose();
    s4.dispose();
    s5.dispose();
    s6.dispose();
    particles.dispose();
    maren.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('drives Harbour coastal loop, Pressure Lance & Kettle Hopper, Creatures #5-8, 6 Curios/Charms, Shrines 4-6 & #83 Kitchen fast-travel spawn', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountBramblewickWorld(container);
    await world.preWarm();
    expect(world.getAllSurfaceIds?.().length).toBeGreaterThanOrEqual(59);

    // 1. Switch to Pebblecove Harbour, verify open south framing, Pressure Lance + Kettle Hopper steam hop!
    world.setZone?.('pebblecove_harbour');
    expect(world.getZone?.()).toBe('pebblecove_harbour');
    expect(world.getSurfaceIds().length).toBe(10);
    world.setEquippedGadget?.('pressure_lance');
    world.setGadgetTier?.('pressure_lance', 3);
    world.setEquippedGadget?.('kettle_hopper');
    world.triggerKettleHop?.(1.25);
    const hSnap = world.update(1 / 60, { ...IDLE_INPUT, spraying: true }, { equippedGadget: 'pressure_lance', kettleHopUnlocked: true });
    expect(Math.abs(hSnap.cameraYawRad)).toBeLessThan(Math.PI * 0.5);

    // 2. Plant coastal Crops #4-6 (snap_pea, puff_kelp, salt_fig)
    world.syncFarmBeds?.([
      { bedId: 'bed:harbour_north', regionId: 'pebblecove_harbour', unlocked: true, cropId: 'snap_pea', growth: 1, wateredBoostSec: 0 },
      { bedId: 'bed:harbour_south', regionId: 'pebblecove_harbour', unlocked: true, cropId: 'puff_kelp', growth: 0.7, wateredBoostSec: 10 },
      { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: true, cropId: 'salt_fig', growth: 1, wateredBoostSec: 0 },
    ]);
    world.emitCropSplash?.('bed:harbour_south');

    // 3. Creatures #5-8 grimy in Harbour -> relocate to Farmstead Yard once rescued!
    for (const cid of ['harbour_seal', 'puffin_chick', 'teacup_crab', 'coastal_otter'] as const) {
      expect(world.getCreatureWorldPosition?.(cid)).not.toBeNull();
      world.syncCreature?.(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
      expect(world.getCreatureWorldPosition?.(cid)).toBeNull();
    }
    world.setZone?.('farmstead_yard');
    world.syncFarmSpruceUps?.(['spruce_flowerboxes', 'spruce_fairy_lights', 'spruce_pond_stones', 'spruce_sea_glass_chimes']);
    for (const cid of ['harbour_seal', 'puffin_chick', 'teacup_crab', 'coastal_otter'] as const) {
      expect(world.getCreatureWorldPosition?.(cid)).not.toBeNull();
      world.triggerCreaturePet?.(cid);
    }
    world.update(1 / 60, IDLE_INPUT);

    // 4. #83 polish: Kitchen fast-travel spawns cleanly at open center (0.4, 1.5) facing North + 6 curios + 6 charms!
    world.setGoldenCharmCount?.(6);
    world.syncCurioTeacups?.([
      'curio:orchard_blossom',
      'curio:orchard_honeycomb',
      'curio:orchard_lavender',
      'curio:harbour_seashell',
      'curio:harbour_beacon',
      'curio:harbour_coral',
    ]);
    world.setZone?.('kitchen');
    const kSnap = world.update(1 / 60, IDLE_INPUT);
    expect(kSnap.playerPosition.x).toBeCloseTo(0.4, 1);
    expect(kSnap.playerPosition.z).toBeCloseTo(1.5, 1);

    // 5. Shrines 4-6 clean & celebrate!
    for (const [z, ids] of [
      ['shrine_cracked_shell', EXPECTED_SHRINE4_IDS],
      ['shrine_harbour_rooftops', EXPECTED_SHRINE5_IDS],
      ['shrine_singing_bell', EXPECTED_SHRINE6_IDS],
    ] as const) {
      world.setZone?.(z);
      expect(world.getSurfaceIds().length).toBe(3);
      for (const id of ids) world.snapSurfaceSpotless(id, true);
      world.triggerShrineCelebration?.();
      world.update(1 / 60, IDLE_INPUT);
    }

    // 6. Hydrate directly from real Stage 3B Golden Save (`stage3b-v4.json`)!
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/golden-saves/stage3b-v4.json');
    const parsed = parseAndValidateBackup(fs.readFileSync(fixturePath, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const migrated = migrateSaveData(parsed.envelope.data);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        world.applySaveData(migrated.data);
        expect(world.getZone?.()).toBe('pebblecove_harbour');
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
