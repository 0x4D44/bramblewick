// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrateSaveData, parseAndValidateBackup } from '../core';
import { SURFACE_MASK_DIMENSIONS, type FrameInputState } from '../core/types';
import {
  SHRINE_FOUR_WINDS_SURFACES,
  SHRINE_GRAND_KETTLE_SURFACES,
  SHRINE_PRISM_ARCH_SURFACES,
  TEAPOT_PEAK_SURFACES,
} from '../data/peak';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import { createMarenCharacter, createPipCharacter } from './characters';
import { buildFarmsteadYardScene } from './farmsteadYardScene';
import { buildFarmhouseKitchenScene } from './kitchenScene';
import { buildShrineFourWindsScene, DEFAULT_SHRINE10_SURFACE_SPECS } from './shrineFourWindsScene';
import { buildShrineGrandKettleScene, DEFAULT_SHRINE12_SURFACE_SPECS } from './shrineGrandKettleScene';
import { buildShrinePrismArchScene, DEFAULT_SHRINE11_SURFACE_SPECS } from './shrinePrismArchScene';
import { mountBramblewickWorld } from './stage1World';
import { buildTeapotPeakScene } from './teapotPeakScene';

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

const EXPECTED_SHRINE10_IDS = Object.keys(DEFAULT_SHRINE10_SURFACE_SPECS);
const EXPECTED_SHRINE11_IDS = Object.keys(DEFAULT_SHRINE11_SURFACE_SPECS);
const EXPECTED_SHRINE12_IDS = Object.keys(DEFAULT_SHRINE12_SURFACE_SPECS);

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

describe('Stage 3D Region 4: Teapot Peak, 3-Phase Climax, Heartfelt Ending Kitchen, 16 Animals & Shrines 10-12', () => {
  it('guarantees >= 98% reachable wash UV coverage across all 22 Stage 3D surfaces', () => {
    const textures = createKitchenTextureLibrary();
    const peak = buildTeapotPeakScene(textures);
    const s10 = buildShrineFourWindsScene(textures);
    const s11 = buildShrinePrismArchScene(textures);
    const s12 = buildShrineGrandKettleScene(textures);

    expect(new Set(peak.surfaces.keys())).toEqual(new Set(TEAPOT_PEAK_SURFACES.map((s) => s.surfaceId)));
    expect(Array.from(s10.surfaces.keys())).toEqual(SHRINE_FOUR_WINDS_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s11.surfaces.keys())).toEqual(SHRINE_PRISM_ARCH_SURFACES.map((s) => s.surfaceId));
    expect(Array.from(s12.surfaces.keys())).toEqual(SHRINE_GRAND_KETTLE_SURFACES.map((s) => s.surfaceId));

    for (const [defs, map] of [
      [TEAPOT_PEAK_SURFACES, peak.surfaces],
      [SHRINE_FOUR_WINDS_SURFACES, s10.surfaces],
      [SHRINE_PRISM_ARCH_SURFACES, s11.surfaces],
      [SHRINE_GRAND_KETTLE_SURFACES, s12.surfaces],
    ] as const) {
      for (const def of defs) {
        const entry = map.get(def.surfaceId)!;
        expect(entry.displayName).toBe(def.displayName);
        expect(entry.maskTier).toBe(def.maskTier);
        expect(entry.grimeType).toBe(def.grimeType);
      }
    }

    for (const entry of [
      ...peak.surfaces.values(),
      ...s10.surfaces.values(),
      ...s11.surfaces.values(),
      ...s12.surfaces.values(),
    ]) {
      const reach = computeWashUvReachability(entry.mesh, SURFACE_MASK_DIMENSIONS[entry.maskTier]);
      expect(reach, `${entry.surfaceId} reachability`).toBeGreaterThanOrEqual(0.98);
    }

    peak.dispose();
    s10.dispose();
    s11.dispose();
    s12.dispose();
    textures.dispose();
  });

  it('keeps programs <= 10, drawCalls <= 95, triangles <= 120k across ALL Stage 3D zones, 16-animal Farmstead Yard & Ending Kitchen', () => {
    const textures = createKitchenTextureLibrary();
    const kitchen = buildFarmhouseKitchenScene(textures);
    kitchen.syncCurioTeacups?.([
      'curio:orchard_blossom',
      'curio:orchard_honeycomb',
      'curio:orchard_lavender',
      'curio:harbour_seashell',
      'curio:harbour_beacon',
      'curio:harbour_coral',
      'curio:greenhouse_fern',
      'curio:greenhouse_lantern',
      'curio:greenhouse_birch',
      'curio:peak_heather',
      'curio:peak_cloud',
      'curio:peak_prism',
    ]);
    kitchen.setEndingCompleted?.(true);

    const yard = buildFarmsteadYardScene(textures);
    yard.syncFarmSpruceUps([
      'spruce_flowerboxes',
      'spruce_fairy_lights',
      'spruce_pond_stones',
      'spruce_sea_glass_chimes',
      'spruce_greenhouse_awning',
      'spruce_plush_animal_beds',
      'spruce_heather_arch',
      'spruce_tea_pavilion',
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
      'highland_calf',
      'mountain_goat',
      'pine_marten',
      'meadow_skylark',
    ] as const) {
      yard.syncRescuedCreature(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
    }

    const peak = buildTeapotPeakScene(textures);
    const s10 = buildShrineFourWindsScene(textures);
    const s11 = buildShrinePrismArchScene(textures);
    const s12 = buildShrineGrandKettleScene(textures);
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    maren.setGoldenCharmCount(12);
    maren.setEquippedGadget('prism_sprayer');
    const pip = createPipCharacter(textures);

    for (const [label, root] of [
      ['ending_kitchen_12_curios', kitchen.root],
      ['farmstead_yard_16_animals_8_spruceups', yard.root],
      ['teapot_peak', peak.root],
      ['shrine_four_winds', s10.root],
      ['shrine_prism_arch', s11.root],
      ['shrine_grand_kettle', s12.root],
    ] as const) {
      const stats = measureZoneBudget(root, [particles.group, maren.root, pip.root]);
      expect(stats.programs, `${label} programs`).toBeLessThanOrEqual(10);
      expect(stats.totalDraws, `${label} draws`).toBeLessThanOrEqual(95);
      expect(stats.triangles, `${label} tris`).toBeLessThanOrEqual(120_000);
    }

    kitchen.dispose();
    yard.dispose();
    peak.dispose();
    s10.dispose();
    s11.dispose();
    s12.dispose();
    particles.dispose();
    maren.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('drives Teapot Peak, 3-Phase Climax, Gale Bellows & Prism Sprayer, Creatures #13-16, 12 Curios/Charms, Shrines 10-12, Ending Kitchen & #108 Farmstead open spawn', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountBramblewickWorld(container);
    await world.preWarm();
    expect(world.getAllSurfaceIds?.().length).toBe(101);

    // #108 polish: Fast-travelling from Orchard to Farmstead Yard spawns in open courtyard facing South (never behind Orchard Gate!)
    world.setZone?.('sunmallow_orchard');
    world.setZone?.('farmstead_yard');
    const yardSnap = world.update(1 / 60, IDLE_INPUT);
    expect(Math.abs(yardSnap.playerPosition.x)).toBeLessThan(1.0);
    expect(yardSnap.cameraYawRad).toBeCloseTo(0.18, 2);

    // Region 4: Teapot Peak
    world.setZone?.('teapot_peak');
    expect(world.getZone?.()).toBe('teapot_peak');
    expect(world.getSurfaceIds().length).toBe(13);

    world.setEquippedGadget?.('gale_bellows');
    world.setGadgetTier?.('gale_bellows', 3);
    world.update(1 / 60, { ...IDLE_INPUT, spraying: true }, { equippedGadget: 'gale_bellows' });
    world.setEquippedGadget?.('prism_sprayer');
    world.setGadgetTier?.('prism_sprayer', 3);
    const peakSnap = world.update(1 / 60, { ...IDLE_INPUT, spraying: true }, { equippedGadget: 'prism_sprayer' });
    expect(Math.abs(peakSnap.cameraYawRad)).toBeLessThan(Math.PI * 0.5);

    // Plant Crops #10-12
    world.syncFarmBeds?.([
      { bedId: 'bed:peak_west', regionId: 'teapot_peak', unlocked: true, cropId: 'frost_leek', growth: 1, wateredBoostSec: 0 },
      { bedId: 'bed:peak_east', regionId: 'teapot_peak', unlocked: true, cropId: 'cloud_oat', growth: 0.75, wateredBoostSec: 12 },
      { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: true, cropId: 'star_rhubarb', growth: 1, wateredBoostSec: 0 },
    ]);
    world.emitCropSplash?.('bed:peak_east');

    // Complete 3-Phase Climax surfaces (triggers calm blooming daisy pot on summit cauldron!)
    world.snapSurfaceSpotless('peak:roast_mist_vents', true);
    world.snapSurfaceSpotless('peak:roast_royal_shell', true);
    world.snapSurfaceSpotless('peak:roast_gravy_core', true);
    world.update(1 / 60, IDLE_INPUT);

    // Creatures #13-16 grimy on Peak -> relocate to Farmstead Yard once rescued!
    for (const cid of ['highland_calf', 'mountain_goat', 'pine_marten', 'meadow_skylark'] as const) {
      expect(world.getCreatureWorldPosition?.(cid)).not.toBeNull();
      world.syncCreature?.(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
      expect(world.getCreatureWorldPosition?.(cid)).toBeNull();
    }
    world.setZone?.('farmstead_yard');
    for (const cid of ['highland_calf', 'mountain_goat', 'pine_marten', 'meadow_skylark'] as const) {
      expect(world.getCreatureWorldPosition?.(cid)).not.toBeNull();
      world.triggerCreaturePet?.(cid);
    }
    world.update(1 / 60, IDLE_INPUT);

    // 12 Curios, 12 Charms & Heartfelt Ending Kitchen (daisy planter + Bram's Honest Soup pot!)
    world.setGoldenCharmCount?.(12);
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
      'curio:peak_heather',
      'curio:peak_cloud',
      'curio:peak_prism',
    ]);
    world.setEndingCompleted?.(true);
    world.setZone?.('kitchen');
    world.update(1 / 60, IDLE_INPUT);

    // Shrines 10-12
    for (const [z, ids] of [
      ['shrine_four_winds', EXPECTED_SHRINE10_IDS],
      ['shrine_prism_arch', EXPECTED_SHRINE11_IDS],
      ['shrine_grand_kettle', EXPECTED_SHRINE12_IDS],
    ] as const) {
      world.setZone?.(z);
      expect(world.getSurfaceIds().length).toBe(3);
      for (const id of ids) world.snapSurfaceSpotless(id, true);
      world.triggerShrineCelebration?.();
      world.update(1 / 60, IDLE_INPUT);
    }

    // Hydrate directly from real Stage 3D Golden Save (`stage3d-v6.json`)!
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/golden-saves/stage3d-v6.json');
    const parsed = parseAndValidateBackup(fs.readFileSync(fixturePath, 'utf8'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const migrated = migrateSaveData(parsed.envelope.data);
      expect(migrated.ok).toBe(true);
      if (migrated.ok) {
        world.applySaveData(migrated.data);
        expect(world.getZone?.()).toBe('teapot_peak');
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
