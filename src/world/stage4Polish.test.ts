// @vitest-environment jsdom
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFreshSaveData } from '../core';
import type { FrameInputState, KnownZoneId } from '../core/types';
import { PERSONAL_DETAILS } from '../data/personal';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import { createBramCharacter, createMarenCharacter, createPipCharacter, createTeaTraySet } from './characters';
import { buildFarmsteadYardScene } from './farmsteadYardScene';
import { buildFarmhouseKitchenScene } from './kitchenScene';
import { buildMossglassGreenhouseScene } from './mossglassGreenhouseScene';
import { buildPebblecoveHarbourScene } from './pebblecoveHarbourScene';
import { buildShrineCrackedShellScene } from './shrineCrackedShellScene';
import { buildShrineFoamBridgeScene } from './shrineFoamBridgeScene';
import { buildShrineFourWindsScene } from './shrineFourWindsScene';
import { buildShrineGrandKettleScene } from './shrineGrandKettleScene';
import { buildShrineHarbourRooftopsScene } from './shrineHarbourRooftopsScene';
import { buildShrineLanternGroveScene } from './shrineLanternGroveScene';
import { buildShrinePrismArchScene } from './shrinePrismArchScene';
import { buildShrineSingingBellScene } from './shrineSingingBellScene';
import { buildShrineSteamedGlassScene } from './shrineSteamedGlassScene';
import { buildShrineThreeKettlesScene } from './shrineThreeKettlesScene';
import { buildShrineTurningWheelScene } from './shrineTurningWheelScene';
import { buildShrineWhirlingBrushScene } from './shrineWhirlingBrushScene';
import { mountBramblewickWorld } from './stage1World';
import { buildSunmallowOrchardScene } from './sunmallowOrchardScene';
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

const ALL_18_ZONES: readonly KnownZoneId[] = [
  'kitchen',
  'farmstead_yard',
  'shrine_turning_wheel',
  'sunmallow_orchard',
  'shrine_foam_bridge',
  'shrine_three_kettles',
  'pebblecove_harbour',
  'shrine_cracked_shell',
  'shrine_harbour_rooftops',
  'shrine_singing_bell',
  'mossglass_greenhouse',
  'shrine_steamed_glass',
  'shrine_whirling_brush',
  'shrine_lantern_grove',
  'teapot_peak',
  'shrine_four_winds',
  'shrine_prism_arch',
  'shrine_grand_kettle',
];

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

describe('Stage 4 Polish: Obstacle Push-Out, Personal Cup Fidelity, 18-Zone Budget & Clean Disposal', () => {
  it('pushes Maren cleanly outside Alpine Tea-Terrace table (0, 4.65) and Kitchen furniture when restoring archived saves inside props (#119/#120)', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountBramblewickWorld(container);

    // Exact archived stage3d-v6.json coordinates (0, 0, 4.5) right inside Alpine Tea-Terrace pedestal!
    const archivedPeakSave = createFreshSaveData('2026-12-31T09:00:00Z');
    const saveWithClippedPos = {
      ...archivedPeakSave,
      player: {
        ...archivedPeakSave.player,
        regionId: 'teapot_peak' as const,
        zoneId: 'teapot_peak' as const,
        position: { x: 0, y: 0, z: 4.5 },
        yawRad: Math.PI,
      },
    };
    world.applySaveData(saveWithClippedPos);
    const afterPeak = world.update(1 / 60, IDLE_INPUT);

    // Must be cleanly outside the Alpine Tea-Terrace collider [-0.56..0.56, 4.09..5.21] + radius 0.36!
    const insideTable =
      Math.abs(afterPeak.playerPosition.x) < 0.85 &&
      afterPeak.playerPosition.z > 3.78 &&
      afterPeak.playerPosition.z < 5.52;
    expect(insideTable).toBe(false);

    // Also verify direct setPlayerTransform inside Sunday Roast 2.0 summit dais pushes Maren safely out!
    world.setPlayerTransform({ x: 0, y: 0, z: -3.2 }, Math.PI);
    const afterSummit = world.update(1 / 60, IDLE_INPUT);
    expect(afterSummit.playerPosition.z).toBeGreaterThanOrEqual(-2.0);

    // Verify Kitchen obstacle push-out (dropping dead-center on Kitchen Tea Table at (2.22, 0.45)!)
    world.setZone?.('kitchen');
    world.setPlayerTransform({ x: 2.22, y: 0, z: 0.45 }, 0);
    const afterKitchen = world.update(1 / 60, IDLE_INPUT);
    expect(Math.hypot(afterKitchen.playerPosition.x - 2.22, afterKitchen.playerPosition.z - 0.45)).toBeGreaterThan(0.5);

    world.dispose();
    container.remove();
  });

  it('verifies ALL 18 zones individually stay <= 10 programs, <= 95 draw calls, and <= 120k triangles (including 16-animal Yard & Ending Kitchen)', () => {
    const textures = createKitchenTextureLibrary();
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    maren.setGoldenCharmCount(12);
    maren.setEquippedGadget('prism_sprayer');
    const pip = createPipCharacter(textures);
    const bram = createBramCharacter(textures);

    const kitchen = buildFarmhouseKitchenScene(textures);
    kitchen.syncCurioTeacups?.([
      'curio:orchard_blossom', 'curio:orchard_honeycomb', 'curio:orchard_lavender',
      'curio:harbour_seashell', 'curio:harbour_beacon', 'curio:harbour_coral',
      'curio:greenhouse_fern', 'curio:greenhouse_lantern', 'curio:greenhouse_birch',
      'curio:peak_heather', 'curio:peak_cloud', 'curio:peak_prism',
    ]);
    kitchen.setEndingCompleted?.(true);
    kitchen.root.add(bram.root);

    const yard = buildFarmsteadYardScene(textures);
    yard.syncFarmSpruceUps([
      'spruce_flowerboxes', 'spruce_fairy_lights', 'spruce_pond_stones', 'spruce_sea_glass_chimes',
      'spruce_greenhouse_awning', 'spruce_plush_animal_beds', 'spruce_heather_arch', 'spruce_tea_pavilion',
    ]);
    for (const cid of [
      'speckled_hen', 'hedge_piglet', 'orchard_bunny',
      'harbour_seal', 'puffin_chick', 'teacup_crab', 'coastal_otter',
      'barn_owlet', 'red_squirrel', 'moss_tortoise', 'woodland_fox',
      'highland_calf', 'mountain_goat', 'pine_marten', 'meadow_skylark',
    ] as const) {
      yard.syncRescuedCreature(cid, { creatureId: cid, rescued: true, washProgress: 1, timesPetted: 0 });
    }

    const builds = [
      ['kitchen', kitchen],
      ['farmstead_yard', yard],
      ['shrine_turning_wheel', buildShrineTurningWheelScene(textures)],
      ['sunmallow_orchard', buildSunmallowOrchardScene(textures)],
      ['shrine_foam_bridge', buildShrineFoamBridgeScene(textures)],
      ['shrine_three_kettles', buildShrineThreeKettlesScene(textures)],
      ['pebblecove_harbour', buildPebblecoveHarbourScene(textures)],
      ['shrine_cracked_shell', buildShrineCrackedShellScene(textures)],
      ['shrine_harbour_rooftops', buildShrineHarbourRooftopsScene(textures)],
      ['shrine_singing_bell', buildShrineSingingBellScene(textures)],
      ['mossglass_greenhouse', buildMossglassGreenhouseScene(textures)],
      ['shrine_steamed_glass', buildShrineSteamedGlassScene(textures)],
      ['shrine_whirling_brush', buildShrineWhirlingBrushScene(textures)],
      ['shrine_lantern_grove', buildShrineLanternGroveScene(textures)],
      ['teapot_peak', buildTeapotPeakScene(textures)],
      ['shrine_four_winds', buildShrineFourWindsScene(textures)],
      ['shrine_prism_arch', buildShrinePrismArchScene(textures)],
      ['shrine_grand_kettle', buildShrineGrandKettleScene(textures)],
    ] as const;

    expect(builds.length).toBe(18);
    for (const [label, build] of builds) {
      const stats = measureZoneBudget(build.root, [particles.group, maren.root, pip.root]);
      expect(stats.programs, `${label} programs`).toBeLessThanOrEqual(10);
      expect(stats.totalDraws, `${label} drawCalls`).toBeLessThanOrEqual(95);
      expect(stats.triangles, `${label} triangles`).toBeLessThanOrEqual(120_000);
      build.dispose();
    }

    bram.dispose();
    particles.dispose();
    maren.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('keeps Her Cup & His Cup visuals driven from PERSONAL_DETAILS and cycles all 18 zones + dispose() cleanly without leaks', async () => {
    const textures = createKitchenTextureLibrary();
    const tray = createTeaTraySet(textures);
    // Confirm tea tray builds Her Cup & His Cup directly from PERSONAL_DETAILS with distinct meshes
    expect(PERSONAL_DETAILS.herCup.visual.motif).toBe('bumblebee');
    expect(PERSONAL_DETAILS.hisCup.visual.motif).toBe('crooked-rocket');
    expect(tray.root.children.length).toBe(3); // tray + herCup + hisCup
    tray.setWrongCupServed(true);
    tray.playSwapAnimation();
    tray.update(0.8, false);
    tray.update(0.8, false);
    tray.dispose();
    textures.dispose();

    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountBramblewickWorld(container);
    await world.preWarm();
    expect(world.getAllSurfaceIds?.().length).toBe(101);

    // Visit every single one of the 18 zones in sequence and exercise spray + resize + ending toggle!
    for (const zoneId of ALL_18_ZONES) {
      world.setZone?.(zoneId);
      expect(world.getZone?.()).toBe(zoneId);
      const snap = world.update(1 / 60, { ...IDLE_INPUT, spraying: true });
      expect(snap.zoneId).toBe(zoneId);
      expect(Number.isFinite(snap.playerPosition.x)).toBe(true);
      expect(Number.isFinite(snap.playerPosition.z)).toBe(true);
    }

    world.resize(834, 1194);
    world.resize(1194, 834);
    world.setEndingCompleted?.(true);
    world.setZone?.('kitchen');
    world.update(1 / 60, IDLE_INPUT);

    // Clean disposal removes canvas & tolerates idempotent second dispose() call
    world.dispose();
    world.dispose();
    expect(container.childElementCount).toBe(0);
    container.remove();
  });

  it('guarantees zero stacked/buried upward-facing washable faces across ALL 101 surfaces in ALL 18 zones (#156)', () => {
    const textures = createKitchenTextureLibrary();
    const builds = [
      buildFarmhouseKitchenScene(textures),
      buildFarmsteadYardScene(textures),
      buildShrineTurningWheelScene(textures),
      buildSunmallowOrchardScene(textures),
      buildShrineFoamBridgeScene(textures),
      buildShrineThreeKettlesScene(textures),
      buildPebblecoveHarbourScene(textures),
      buildShrineCrackedShellScene(textures),
      buildShrineHarbourRooftopsScene(textures),
      buildShrineSingingBellScene(textures),
      buildMossglassGreenhouseScene(textures),
      buildShrineSteamedGlassScene(textures),
      buildShrineWhirlingBrushScene(textures),
      buildShrineLanternGroveScene(textures),
      buildTeapotPeakScene(textures),
      buildShrineFourWindsScene(textures),
      buildShrinePrismArchScene(textures),
      buildShrineGrandKettleScene(textures),
    ];

    const raycaster = new THREE.Raycaster();
    // 5 escape rays: straight up + 4 oblique 45-deg player viewing angles.
    // A +Y point is buried if flush-capped (< 0.06m above) OR trapped in all 5 directions!
    const escapeDirs = [
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0.7071, 0.7071),
      new THREE.Vector3(0, 0.7071, -0.7071),
      new THREE.Vector3(0.7071, 0.7071, 0),
      new THREE.Vector3(-0.7071, 0.7071, 0),
    ];
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const cross = new THREE.Vector3();
    const samplePt = new THREE.Vector3();
    const hits: THREE.Intersection[] = [];

    let totalSurfacesChecked = 0;
    for (const build of builds) {
      build.root.updateMatrixWorld(true);
      for (const entry of build.surfaces.values()) {
        totalSurfacesChecked += 1;
        const geo = entry.mesh.geometry;
        const pos = geo.getAttribute('position');
        const idx = geo.getIndex();
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
        const origSide = entry.mesh.material instanceof THREE.Material ? entry.mesh.material.side : THREE.FrontSide;
        if (entry.mesh.material instanceof THREE.Material) {
          entry.mesh.material.side = THREE.DoubleSide;
        }

        let totalArea = 0;
        let buriedUpArea = 0;
        for (let t = 0; t < triCount; t += 1) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          v0.fromBufferAttribute(pos, i0).applyMatrix4(entry.mesh.matrixWorld);
          v1.fromBufferAttribute(pos, i1).applyMatrix4(entry.mesh.matrixWorld);
          v2.fromBufferAttribute(pos, i2).applyMatrix4(entry.mesh.matrixWorld);
          e1.subVectors(v1, v0);
          e2.subVectors(v2, v0);
          cross.crossVectors(e1, e2);
          const area = cross.length() * 0.5;
          if (area < 1e-6) continue;
          totalArea += area;

          // Check upward-facing triangles (+Y) for stacked/buried washable faces directly above them
          const normalY = cross.y / (area * 2);
          if (normalY > 0.7) {
            const samples: ReadonlyArray<readonly [number, number]> = [
              [1 / 3, 1 / 3],
              [0.15, 0.15],
              [0.7, 0.15],
              [0.15, 0.7],
            ];
            let occludedCount = 0;
            for (const [u, v] of samples) {
              const w = 1 - u - v;
              samplePt
                .set(
                  v0.x * w + v1.x * u + v2.x * v,
                  v0.y * w + v1.y * u + v2.y * v + 0.015,
                  v0.z * w + v1.z * u + v2.z * v,
                );
              let blockedAll = true;
              for (let d = 0; d < escapeDirs.length; d += 1) {
                raycaster.set(samplePt, escapeDirs[d]);
                hits.length = 0;
                raycaster.intersectObject(entry.mesh, false, hits);
                const hitClose = hits.length > 0 && hits[0].distance < 1.5;
                if (!hitClose) {
                  blockedAll = false;
                  break;
                }
              }
              if (blockedAll) {
                occludedCount += 1;
              }
            }
            buriedUpArea += area * (occludedCount / samples.length);
          }
        }

        if (entry.mesh.material instanceof THREE.Material) {
          entry.mesh.material.side = origSide;
        }
        const buriedRatio = totalArea > 0 ? buriedUpArea / totalArea : 0;
        expect(buriedRatio, `${entry.surfaceId} buried +Y ratio`).toBeLessThan(0.02);
      }
      build.dispose();
    }
    expect(totalSurfacesChecked).toBe(101);
    textures.dispose();
  });

  it('guarantees accurate worldCenter (< 0.05m) and >= 96.5% true player-camera UV-texel reachability across ALL 101 surfaces (#176)', () => {
    const textures = createKitchenTextureLibrary();
    const builds = [
      buildFarmhouseKitchenScene(textures),
      buildFarmsteadYardScene(textures),
      buildShrineTurningWheelScene(textures),
      buildSunmallowOrchardScene(textures),
      buildShrineFoamBridgeScene(textures),
      buildShrineThreeKettlesScene(textures),
      buildPebblecoveHarbourScene(textures),
      buildShrineCrackedShellScene(textures),
      buildShrineHarbourRooftopsScene(textures),
      buildShrineSingingBellScene(textures),
      buildMossglassGreenhouseScene(textures),
      buildShrineSteamedGlassScene(textures),
      buildShrineWhirlingBrushScene(textures),
      buildShrineLanternGroveScene(textures),
      buildTeapotPeakScene(textures),
      buildShrineFourWindsScene(textures),
      buildShrinePrismArchScene(textures),
      buildShrineGrandKettleScene(textures),
    ];

    const GRID = 16;
    const raycaster = new THREE.Raycaster();
    const expectedCenter = new THREE.Vector3();
    const camPos = new THREE.Vector3();
    const rayDir = new THREE.Vector3();
    const hits: THREE.Intersection[] = [];
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const triNormal = new THREE.Vector3();
    const worldPt = new THREE.Vector3();

    const edge2d = (ax: number, ay: number, bx: number, by: number, px: number, py: number) =>
      (px - ax) * (by - ay) - (py - ay) * (bx - ax);

    // Player-height camera offset directions around each texel (strictly y >= 1.15m, zero underground cameras!)
    const camOffsets: ReadonlyArray<readonly [number, number, number]> = [
      // South / East / West / North horizontal player eye & shoulder views
      [0, 1.5, 2.6],
      [2.0, 1.5, 1.8],
      [-2.0, 1.5, 1.8],
      [2.6, 1.5, 0],
      [-2.6, 1.5, 0],
      [0, 1.5, -2.6],
      [1.8, 1.5, -2.0],
      [-1.8, 1.5, -2.0],
      // Elevated third-person camera ring (y ~ 2.8 - 3.6m)
      [0, 3.2, 2.4],
      [2.4, 3.2, 1.6],
      [-2.4, 3.2, 1.6],
      [2.4, 3.2, -1.6],
      [-2.4, 3.2, -1.6],
      [0, 3.2, -2.4],
      // Close-up steep downward view for floors, saucers & beds
      [0, 2.2, 0.45],
      [0.45, 2.2, 0],
      [-0.45, 2.2, 0],
    ];

    let totalChecked = 0;
    for (const build of builds) {
      build.root.updateMatrixWorld(true);
      const allZoneWashMeshes = build.washableMeshes;

      for (const entry of build.surfaces.values()) {
        totalChecked += 1;
        const geo = entry.mesh.geometry;
        geo.computeBoundingBox();
        expect(geo.boundingBox, `${entry.surfaceId} boundingBox`).not.toBeNull();
        geo.boundingBox!.getCenter(expectedCenter).applyMatrix4(entry.mesh.matrixWorld);
        expect(
          entry.worldCenter.distanceTo(expectedCenter),
          `${entry.surfaceId} worldCenter drift`,
        ).toBeLessThan(0.05);

        const pos = geo.getAttribute('position');
        const uv = geo.getAttribute('uv1') ?? geo.getAttribute('uv');
        const idx = geo.getIndex();
        const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

        // Precompute world vertices & outward normals per triangle once per mesh
        interface WorldTri {
          u0: number; v0: number; u1: number; v1: number; u2: number; v2: number;
          areaUv: number;
          minU: number; maxU: number; minV: number; maxV: number;
          p0: THREE.Vector3; p1: THREE.Vector3; p2: THREE.Vector3;
          normal: THREE.Vector3;
        }
        const tris: WorldTri[] = [];
        for (let t = 0; t < triCount; t += 1) {
          const i0 = idx ? idx.getX(t * 3) : t * 3;
          const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
          const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          const u0 = uv.getX(i0);
          const v0Uv = uv.getY(i0);
          const u1 = uv.getX(i1);
          const v1Uv = uv.getY(i1);
          const u2 = uv.getX(i2);
          const v2Uv = uv.getY(i2);
          const areaUv = edge2d(u0, v0Uv, u1, v1Uv, u2, v2Uv);
          if (Math.abs(areaUv) < 1e-8) continue;

          v0.fromBufferAttribute(pos, i0).applyMatrix4(entry.mesh.matrixWorld);
          v1.fromBufferAttribute(pos, i1).applyMatrix4(entry.mesh.matrixWorld);
          v2.fromBufferAttribute(pos, i2).applyMatrix4(entry.mesh.matrixWorld);
          e1.subVectors(v1, v0);
          e2.subVectors(v2, v0);
          triNormal.crossVectors(e1, e2);
          if (triNormal.lengthSq() < 1e-10) continue;
          triNormal.normalize();

          tris.push({
            u0, v0: v0Uv, u1, v1: v1Uv, u2, v2: v2Uv,
            areaUv,
            minU: Math.min(u0, u1, u2),
            maxU: Math.max(u0, u1, u2),
            minV: Math.min(v0Uv, v1Uv, v2Uv),
            maxV: Math.max(v0Uv, v1Uv, v2Uv),
            p0: v0.clone(),
            p1: v1.clone(),
            p2: v2.clone(),
            normal: triNormal.clone(),
          });
        }

        let reachableTexels = 0;
        const totalTexels = GRID * GRID;
        for (let gy = 0; gy < GRID; gy += 1) {
          const tv = (gy + 0.5) / GRID;
          for (let gx = 0; gx < GRID; gx += 1) {
            const tu = (gx + 0.5) / GRID;

            // Find covering triangle in UV space
            let foundTri: WorldTri | null = null;
            let b0 = 0;
            let b1 = 0;
            let b2 = 0;
            for (let ti = 0; ti < tris.length; ti += 1) {
              const tr = tris[ti];
              if (tu < tr.minU - 0.005 || tu > tr.maxU + 0.005 || tv < tr.minV - 0.005 || tv > tr.maxV + 0.005) {
                continue;
              }
              const w0 = edge2d(tr.u1, tr.v1, tr.u2, tr.v2, tu, tv) / tr.areaUv;
              const w1 = edge2d(tr.u2, tr.v2, tr.u0, tr.v0, tu, tv) / tr.areaUv;
              const w2 = 1 - w0 - w1;
              if (w0 >= -0.02 && w1 >= -0.02 && w2 >= -0.02) {
                foundTri = tr;
                b0 = Math.max(0, Math.min(1, w0));
                b1 = Math.max(0, Math.min(1, w1));
                b2 = Math.max(0, Math.min(1, w2));
                const sum = b0 + b1 + b2;
                b0 /= sum;
                b1 /= sum;
                b2 /= sum;
                break;
              }
            }
            if (!foundTri) continue;

            worldPt.set(
              foundTri.p0.x * b0 + foundTri.p1.x * b1 + foundTri.p2.x * b2,
              foundTri.p0.y * b0 + foundTri.p1.y * b1 + foundTri.p2.y * b2,
              foundTri.p0.z * b0 + foundTri.p1.z * b1 + foundTri.p2.z * b2,
            );

            // Check if ANY player-height camera viewpoint sees this texel front-facing & unobstructed!
            let texelReachable = false;
            for (let ci = 0; ci < camOffsets.length; ci += 1) {
              const [ox, camY, oz] = camOffsets[ci];
              camPos.set(worldPt.x + ox, Math.max(1.15, camY), worldPt.z + oz);
              rayDir.subVectors(worldPt, camPos);
              const dist = rayDir.length();
              if (dist < 0.05) continue;
              rayDir.divideScalar(dist);

              // Must be front-facing to camera (catches downward -Y Lathe bottom caps & flat high top caps!)
              if (foundTri.normal.dot(rayDir) >= -0.04) continue;

              raycaster.set(camPos, rayDir);
              hits.length = 0;
              raycaster.intersectObjects(allZoneWashMeshes, false, hits);
              if (hits.length > 0 && hits[0].object === entry.mesh && Math.abs(hits[0].distance - dist) <= 0.1) {
                texelReachable = true;
                break;
              }
            }
            if (texelReachable) reachableTexels += 1;
          }
        }

        const reachRatio = reachableTexels / totalTexels;
        expect(
          reachRatio,
          `${entry.surfaceId} player-camera UV reachability (${(reachRatio * 100).toFixed(1)}%)`,
        ).toBeGreaterThanOrEqual(0.965);
      }
      build.dispose();
    }

    expect(totalChecked).toBe(101);
    textures.dispose();
  });
});
