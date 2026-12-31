// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrateSaveData, parseAndValidateBackup } from '../core';
import { SURFACE_MASK_DIMENSIONS, type FrameInputState } from '../core/types';
import {
  MOSSGLASS_GREENHOUSE_SURFACES,
  SHRINE_LANTERN_GROVE_SURFACES,
  SHRINE_STEAMED_GLASS_SURFACES,
  SHRINE_WHIRLING_BRUSH_SURFACES,
} from '../data/greenhouse';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import { createMarenCharacter, createPipCharacter } from './characters';
import { buildFarmsteadYardScene } from './farmsteadYardScene';
import { buildMossglassGreenhouseScene } from './mossglassGreenhouseScene';
import { buildShrineLanternGroveScene } from './shrineLanternGroveScene';
import { buildShrineSteamedGlassScene } from './shrineSteamedGlassScene';
import { buildShrineWhirlingBrushScene } from './shrineWhirlingBrushScene';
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

const EXPECTED_SHRINE7_IDS = ['shrine7:shutter_west', 'shrine7:shutter_east', 'shrine7:prism_pedestal'];
const EXPECTED_SHRINE8_IDS = ['shrine8:mosaic_outer', 'shrine8:mosaic_middle', 'shrine8:mosaic_center'];
const EXPECTED_SHRINE9_IDS = ['shrine9:geyser_north', 'shrine9:geyser_south', 'shrine9:lantern_arch'];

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

describe('Stage 3C Region 3: Mossglass Greenhouse, Taffy-Vines, Steam Wand, Whisk Spinner, Creatures #9-12 & Shrines 7-9', () => {
  it('guarantees 100% matching IDs and >= 98% reachable wash UV coverage across all 20 Stage 3C surfaces', () => {
    const textures = createKitchenTextureLibrary();
    const gh = buildMossglassGreenhouseScene(textures);
    const s7 = buildShrineSteamedGlassScene(textures);
    const s8 = buildShrineWhirlingBrushScene(textures);
    const s9 = buildShrineLanternGroveScene(textures);

    expect(new Set(gh.surfaces.keys())).toEqual(new Set(MOSSGLASS_GREENHOUSE_SURFACES.map((s) => s.surfaceId)));
    expect(Array.from(s7.surfaces.keys())).toEqual(SHRINE_STEAMED_GLASS_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s8.surfaces.keys())).toEqual(SHRINE_WHIRLING_BRUSH_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s9.surfaces.keys())).toEqual(SHRINE_LANTERN_GROVE_SURFACES.map((s) => s.surfaceId));

    for (const [defs, map] of [
      [MOSSGLASS_GREENHOUSE_SURFACES, gh.surfaces],
      [SHRINE_STEAMED_GLASS_SURFACES, s7.surfaces],
      [SHRINE_WHIRLING_BRUSH_SURFACES, s8.surfaces],
      [SHRINE_LANTERN_GROVE_SURFACES, s9.surfaces],
    ] as const) {
      for (const def of defs) {
        const entry = map.get(def.surfaceId)!;
        expect(entry.displayName).toBe(def.displayName);
        expect(entry.maskTier).toBe(def.maskTier);
        expect(entry.grimeType).toBe(def.grimeType);
      }
    }

    for (const entry of [
      ...gh.surfaces.values(),
      ...s7.surfaces.values(),
      ...s8.surfaces.values(),
      ...s9.surfaces.values(),
    ]) {
      const reach = computeWashUvReachability(entry.mesh, SURFACE_MASK_DIMENSIONS[entry.maskTier]);
      expect(reach, `${entry.surfaceId} reachability`).toBeGreaterThanOrEqual(0.98);
    }

    gh.dispose();
    s7.dispose();
    s8.dispose();
    s9.dispose();
    textures.dispose();
  });

  it('keeps WebGL shader programs <= 10 and draw calls <= 95 in EVERY Stage 3C zone AND 12-animal Farmstead Yard', () => {
    const textures = createKitchenTextureLibrary();
    const yard = buildFarmsteadYardScene(textures);
    // Activate ALL 12 rescued animals + ALL 6 spruce-ups on Farmstead Yard to stress-test draw calls!
    yard.syncFarmSpruceUps([
      'spruce_flowerboxes',
      'spruce_fairy_lights',
      'spruce_pond_stones',
      'spruce_sea_glass_chimes',
      'spruce_greenhouse_awning',
      'spruce_plush_animal_beds',
    ]);
    for (const cid of [
      'speckled_hen',
      'hedge_piglet',
      'orchard_bunny',
      'harbour_seal',
      'puffin_chick',
      'teacup_crab',
      'coastal_otter',
      'barn_owlet',
      'red_squirrel',
      'moss_tortoise',
      'woodland_fox',
    ] as const) {
      yard.syncRescuedCreature(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
    }

    const gh = buildMossglassGreenhouseScene(textures);
    const s7 = buildShrineSteamedGlassScene(textures);
    const s8 = buildShrineWhirlingBrushScene(textures);
    const s9 = buildShrineLanternGroveScene(textures);
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    maren.setGoldenCharmCount(9);
    const pip = createPipCharacter(textures);

    for (const [label, root] of [
      ['farmstead_yard_12_animals', yard.root],
      ['mossglass_greenhouse', gh.root],
      ['shrine_steamed_glass', s7.root],
      ['shrine_whirling_brush', s8.root],
      ['shrine_lantern_grove', s9.root],
    ] as const) {
      const stats = measureZoneBudget(root, [particles.group, maren.root, pip.root]);
      expect(stats.programs, `${label} programs`).toBeLessThanOrEqual(10);
      expect(stats.totalDraws, `${label} draws`).toBeLessThanOrEqual(95);
      expect(stats.triangles, `${label} tris`).toBeLessThanOrEqual(120_000);
    }

    yard.dispose();
    gh.dispose();
    s7.dispose();
    s8.dispose();
    s9.dispose();
    particles.dispose();
    maren.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('drives Mossglass Greenhouse loop, Steam Wand & Whisk Spinner, Creatures #9-12, 9 Curios/Charms & Shrines 7-9', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountBramblewickWorld(container);
    await world.preWarm();
    expect(world.getAllSurfaceIds?.().length).toBeGreaterThanOrEqual(79);

    world.setZone?.('mossglass_greenhouse');
    expect(world.getZone?.()).toBe('mossglass_greenhouse');
    expect(world.getSurfaceIds().length).toBe(11);
    world.setEquippedGadget?.('steam_wand');
    world.setGadgetTier?.('steam_wand', 3);
    world.update(1 / 60, { ...IDLE_INPUT, spraying: true }, { equippedGadget: 'steam_wand' });
    world.setEquippedGadget?.('whisk_spinner');
    const ghSnap = world.update(1 / 60, { ...IDLE_INPUT, spraying: true }, { equippedGadget: 'whisk_spinner' });
    expect(Math.abs(ghSnap.cameraYawRad)).toBeLessThan(Math.PI * 0.5);

    // Plant Crops #7-9
    world.syncFarmBeds?.([
      { bedId: 'bed:greenhouse_west', regionId: 'mossglass_greenhouse', unlocked: true, cropId: 'sun_ginger', growth: 1, wateredBoostSec: 0 },
      { bedId: 'bed:greenhouse_east', regionId: 'mossglass_greenhouse', unlocked: true, cropId: 'glow_chamomile', growth: 0.7, wateredBoostSec: 10 },
      { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: true, cropId: 'velvet_plum', growth: 1, wateredBoostSec: 0 },
    ]);
    world.emitCropSplash?.('bed:greenhouse_east');

    // Creatures #9-12 grimy in Greenhouse -> relocate to Farmstead Yard once rescued!
    for (const cid of ['barn_owlet', 'red_squirrel', 'moss_tortoise', 'woodland_fox'] as const) {
      expect(world.getCreatureWorldPosition?.(cid)).not.toBeNull();
      world.syncCreature?.(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
      expect(world.getCreatureWorldPosition?.(cid)).toBeNull();
    }
    world.setZone?.('farmstead_yard');
    for (const cid of ['barn_owlet', 'red_squirrel', 'moss_tortoise', 'woodland_fox'] as const) {
      expect(world.getCreatureWorldPosition?.(cid)).not.toBeNull();
      world.triggerCreaturePet?.(cid);
    }
    world.update(1 / 60, IDLE_INPUT);

    // 9 Curios & 9 Charms!
    world.setGoldenCharmCount?.(9);
    world.syncCurioTeacups?.([
      'curio:orchard_blossom',
      'curio:orchard_honeycomb',
      'curio:orchard_lavender',
      'curio:harbour_seashell',
      'curio:harbour_beacon',
      'curio:harbour_coral',
      'curio:greenhouse_fern',
      'curio:greenhouse_lantern',
      'curio:greenhouse_birch',
    ]);
    world.setZone?.('kitchen');
    world.update(1 / 60, IDLE_INPUT);

    // Shrines 7-9
    for (const [z, ids] of [
      ['shrine_steamed_glass', EXPECTED_SHRINE7_IDS],
      ['shrine_whirling_brush', EXPECTED_SHRINE8_IDS],
      ['shrine_lantern_grove', EXPECTED_SHRINE9_IDS],
    ] as const) {
      world.setZone?.(z);
      expect(world.getSurfaceIds().length).toBe(3);
      for (const id of ids) world.snapSurfaceSpotless(id, true);
      world.triggerShrineCelebration?.();
      world.update(1 / 60, IDLE_INPUT);
    }

    // Hydrate directly from real Stage 3C Golden Save (`stage3c-v5.json`)!
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/golden-saves/stage3c-v5.json');
    const parsed = parseAndValidateBackup(fs.readFileSync(fixturePath, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const migrated = migrateSaveData(parsed.envelope.data);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        world.applySaveData(migrated.data);
        expect(world.getZone?.()).toBe('mossglass_greenhouse');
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
