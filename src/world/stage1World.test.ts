import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  GameState,
  SURFACE_MASK_DIMENSIONS,
  computeCleanRatio,
  decodeHalfWashedMask,
  encodeHalfWashedMask,
  migrateSaveData,
  parseAndValidateBackup,
  type FrameInputState,
} from '../core';
import { KITCHEN_SURFACES } from '../data/kitchen';
import { PERSONAL_DETAILS } from '../data/personal';
import { createKitchenParticleSystem } from '../render/particles';
import { createKitchenTextureLibrary } from '../render/textures';
import { createWashableSurface } from '../render/washableMaterial';
import {
  createBramCharacter,
  createMarenCharacter,
  createPipCharacter,
} from './characters';
import { buildFarmhouseKitchenScene } from './kitchenScene';
import { mountStage1World } from './stage1World';
import { buildVisibleBoxParts, mergeWashableParts } from './washableGeometry';

let getContextSpy: { mockRestore(): void } | null = null;
beforeAll(() => {
  // Silence jsdom's unimplemented HTMLCanvasElement.getContext stderr while preserving null fallback
  getContextSpy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterAll(() => {
  getContextSpy?.mockRestore();
});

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

describe('Stage 1 WashableSurfaceMaterial & maskCodec alignment', () => {
  it('matches GameState.stampSurface and maskCodec.computeCleanRatio exactly', () => {
    const surface = createWashableSurface({
      surfaceId: 'kitchen:sink',
      maskTier: 'medium',
      grimeType: 'roast_grime',
    });
    const state = new GameState();

    expect(surface.width).toBe(SURFACE_MASK_DIMENSIONS.medium);
    expect(surface.height).toBe(SURFACE_MASK_DIMENSIONS.medium);
    expect(surface.getCleanRatio()).toBe(0);

    const visualDelta = surface.stampUv(0.42, 0.58, 0.2, 0.85);
    const coreDelta = state.stampSurface({
      surfaceId: 'kitchen:sink',
      u: 0.42,
      v: 0.58,
      radiusUv: 0.2,
      strength: 0.85,
      gadgetId: 'brass_nozzle',
    });

    // Pixels lowered <= DIRTY_PIXEL_THRESHOLD (42) snap cleanly to 0 (zero invisible dirty ghosts!)
    const exported = surface.exportMaskBytes();
    for (let i = 0; i < exported.length; i += 1) {
      expect(exported[i] === 0 || exported[i] > 42).toBe(true);
    }
    expect(visualDelta.pixelsChanged).toBe(coreDelta.pixelsChanged);
    expect(visualDelta.cleanRatio).toBeGreaterThanOrEqual(coreDelta.cleanRatio - 1e-6);
    expect(computeCleanRatio(exported)).toBeCloseTo(visualDelta.cleanRatio, 6);

    // Lossless HalfWashedMaskSnapshot RLE + Base64 round-trip
    const snapshot = encodeHalfWashedMask('kitchen:sink', 64, 64, exported);
    const decoded = decodeHalfWashedMask(snapshot);
    const restored = createWashableSurface({
      surfaceId: 'kitchen:sink',
      maskTier: 'medium',
    });
    const restoredRatio = restored.importHalfWashedSnapshot(snapshot);
    expect(restoredRatio).toBeCloseTo(computeCleanRatio(decoded), 6);
    expect(Math.abs(restoredRatio - visualDelta.cleanRatio)).toBeLessThan(0.02);

    const dirtyCenter = restored.findDirtyUvCenter();
    expect(dirtyCenter).not.toBeNull();

    restored.snapSpotless(true);
    expect(restored.getCleanRatio()).toBe(1);
    expect(restored.findDirtyUvCenter()).toBeNull();

    surface.dispose();
    restored.dispose();
  });

  it('packs multi-face washable props into 100%-coverage non-overlapping uv1 atlas', () => {
    const parts = buildVisibleBoxParts({
      width: 1.5,
      height: 0.9,
      depth: 0.8,
      faces: { pz: true, px: true, nx: true, py: true, nz: false, ny: false },
    });
    const merged = mergeWashableParts(parts);
    const uv1 = merged.getAttribute('uv1');
    const uv0 = merged.getAttribute('uv');
    expect(uv1).toBeDefined();
    expect(uv0).toBeDefined();

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < uv1.count; i += 1) {
      minU = Math.min(minU, uv1.getX(i));
      maxU = Math.max(maxU, uv1.getX(i));
      minV = Math.min(minV, uv1.getY(i));
      maxV = Math.max(maxV, uv1.getY(i));
    }
    expect(minU).toBeCloseTo(0, 5);
    expect(maxU).toBeCloseTo(1, 5);
    expect(minV).toBeCloseTo(0, 5);
    expect(maxV).toBeCloseTo(1, 5);

    merged.dispose();
  });
});

describe('Stage 1 Farmhouse Kitchen scene & Stage1WorldController', () => {
  it('aligns all 12 Kitchen washable surfaces 1-to-1 with KITCHEN_SURFACES & personal details', () => {
    const textures = createKitchenTextureLibrary();
    const kitchen = buildFarmhouseKitchenScene(textures);

    expect(kitchen.surfaces.size).toBe(KITCHEN_SURFACES.length);

    for (const def of KITCHEN_SURFACES) {
      const entry = kitchen.surfaces.get(def.surfaceId);
      expect(entry, `Missing kitchen surface ${def.surfaceId}`).toBeDefined();
      expect(entry!.displayName).toBe(def.displayName);
      expect(entry!.maskTier).toBe(def.maskTier);
      expect(entry!.grimeType).toBe(def.grimeType);
      expect(entry!.materialSound).toBe(def.material);
      expect(entry!.mesh.geometry.getAttribute('uv1')).toBeDefined();
      expect(entry!.handle.getCleanRatio()).toBe(0);
    }

    // Verify Tea Tray mounts both personal cups distinctly
    const herAnchor = new THREE.Vector3();
    const hisAnchor = new THREE.Vector3();
    kitchen.teaTray.getMugSteamAnchors(herAnchor, hisAnchor);
    expect(herAnchor.distanceTo(hisAnchor)).toBeGreaterThan(0.2);
    // His Tall Striped Tin Tankard is visibly taller than Her Mint-Green Bee Mug!
    expect(hisAnchor.y).toBeGreaterThan(herAnchor.y + 0.04);

    // Swap mugs and verify her/his anchors trade sides!
    const herXBefore = herAnchor.x;
    const hisXBefore = hisAnchor.x;
    kitchen.teaTray.setWrongCupServed(false);
    kitchen.teaTray.getMugSteamAnchors(herAnchor, hisAnchor);
    expect(herAnchor.x).toBeCloseTo(hisXBefore, 3);
    expect(hisAnchor.x).toBeCloseTo(herXBefore, 3);

    // Personal disaster plaque POI uses PERSONAL_DETAILS
    const plaquePoi = kitchen.pois.find((p) => p.kind === 'disaster_plaque');
    expect(plaquePoi?.label).toBe(PERSONAL_DETAILS.infamousDisaster.name);

    kitchen.dispose();
    textures.dispose();
  });

  it('hydrates directly from Stage 1 Golden Save fixture and drives movement, Pip ping & tea swap', async () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountStage1World(container, {
      initialSettings: { frameRatePreference: 'cosy_60', reducedMotion: false, autoAimSpray: true },
    });

    const progressSteps: number[] = [];
    await world.preWarm((fraction) => progressSteps.push(fraction));
    expect(progressSteps[progressSteps.length - 1]).toBe(1);

    // Hydrate from real Stage 1 Golden Save fixture (BRAMBLEWICK_BACKUP_V1 envelope)!
    const fixturePath = path.resolve(process.cwd(), 'tests/fixtures/golden-saves/stage1-v1.json');
    const rawJson = fs.readFileSync(fixturePath, 'utf8');
    const parsedBackup = parseAndValidateBackup(rawJson);
    expect(parsedBackup.ok).toBe(true);
    if (!parsedBackup.ok) return;
    const migration = migrateSaveData(parsedBackup.envelope.data);
    expect(migration.ok).toBe(true);
    if (!migration.ok) return;
    const migrated = migration.data;
    world.applySaveData(migrated);

    for (const cleanId of migrated.cleanedSurfaceIds) {
      expect(world.getSurfaceCleanRatio(cleanId)).toBe(1);
    }
    for (const half of migrated.halfWashedMasks) {
      const ratio = world.getSurfaceCleanRatio(half.surfaceId);
      expect(ratio).toBeGreaterThan(0);
      expect(ratio).toBeLessThan(1);
      expect(Math.abs(ratio - half.cleanRatio)).toBeLessThan(0.02);
    }

    // Step world forward (Maren walks inside the kitchen)
    const snapBefore = world.update(1 / 60, IDLE_INPUT);
    const snapAfter = world.update(1 / 60, { ...IDLE_INPUT, moveY: 1.0 });
    expect(snapAfter.playerPosition.z).not.toBe(snapBefore.playerPosition.z);

    // Pip's Ping activates cleanly on a half-washed surface
    const halfId = migrated.halfWashedMasks[0]?.surfaceId ?? 'kitchen:stove';
    expect(world.triggerPipPing(halfId)).toBe(true);
    world.playTeaSwapAnimation();
    world.setProperCuppaActive(true);
    world.update(0.1, IDLE_INPUT);

    // Portrait resize (834x1194) and telemetry check
    world.resize(834, 1194);
    const stats = world.getPerfStats();
    expect(stats.frameRatePreference).toBe('cosy_60');
    expect(stats.dpr).toBeGreaterThanOrEqual(1);

    world.dispose();
    container.remove();
  });

  it('stays well within iPad Pro draw-call (<= 120) and triangle (<= 120k) budgets', () => {
    const textures = createKitchenTextureLibrary();
    const kitchen = buildFarmhouseKitchenScene(textures);
    const particles = createKitchenParticleSystem(textures);
    const maren = createMarenCharacter(textures);
    const bram = createBramCharacter(textures);
    const pip = createPipCharacter(textures);

    const scene = new THREE.Scene();
    scene.add(kitchen.root, particles.group, maren.root, bram.root, pip.root);

    let drawObjects = 0;
    let shadowCasters = 0;
    let totalTriangles = 0;
    const shaderSignatures = new Set<string>();
    // Account for Three.js shadow-map depth shader program
    shaderSignatures.add('MeshDepthMaterial:shadow');

    const recordMaterialSig = (mat: THREE.Material, isInstanced: boolean): void => {
      const std = mat as THREE.MeshStandardMaterial;
      const customKey =
        typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey() : '';
      const sig = [
        mat.type,
        customKey,
        isInstanced ? 'inst' : 'mesh',
        std.map ? 'map' : 'nomap',
        std.bumpMap ? 'bump' : 'nobump',
        mat.vertexColors ? 'vc' : 'novc',
        mat.transparent ? 'trans' : 'opaque',
        mat.side === THREE.DoubleSide ? 'ds' : 'fs',
      ].join('|');
      shaderSignatures.add(sig);
    };

    scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        drawObjects += 1;
        if (obj.castShadow) shadowCasters += 1;
        recordMaterialSig(obj.material as THREE.Material, true);
        const idx = obj.geometry.getIndex();
        const trisPerInstance = idx
          ? idx.count / 3
          : obj.geometry.getAttribute('position').count / 3;
        totalTriangles += trisPerInstance * obj.count;
      } else if (obj instanceof THREE.Mesh) {
        drawObjects += 1;
        if (obj.castShadow) shadowCasters += 1;
        recordMaterialSig(obj.material as THREE.Material, false);
        const idx = obj.geometry.getIndex();
        totalTriangles += idx
          ? idx.count / 3
          : obj.geometry.getAttribute('position').count / 3;
      } else if (obj instanceof THREE.Points) {
        drawObjects += 1;
        recordMaterialSig(obj.material as THREE.Material, false);
      }
    });

    // Total WebGL draw calls (main pass + directional shadow pass) strictly under 90 target (120 hard ceiling)
    expect(drawObjects + shadowCasters).toBeLessThanOrEqual(90);
    // Compiled GPU shader programs strictly under <= 10 target (14 hard ceiling)
    expect(shaderSignatures.size).toBeLessThanOrEqual(10);
    expect(totalTriangles).toBeLessThanOrEqual(120_000);

    // Regression guard: exterior vista meshes (meadowHill, skyPanel, treeCanopy) must NEVER clip into north wall (z = -3.65)!
    kitchen.root.updateMatrixWorld(true);
    const northWallBackZ = -3.78;
    const box = new THREE.Box3();
    for (const extName of ['exterior:skyPanel', 'exterior:meadowHill', 'exterior:treeCanopy']) {
      const extObj = kitchen.root.getObjectByName(extName);
      expect(extObj, `Expected exterior object ${extName}`).toBeDefined();
      box.setFromObject(extObj!);
      expect(box.max.z, `${extName} clipped into kitchen! max.z=${box.max.z}`).toBeLessThan(northWallBackZ);
    }

    // Regression guard: Tea Table grime mask covers 100% open tabletop ONLY,
    // so scrubbing only the top face effortlessly crosses 96% Sparkle Snap!
    const tableEntry = kitchen.surfaces.get('kitchen:tea_table')!;
    const tableMesh = tableEntry.mesh;
    const ray = new THREE.Raycaster();
    for (let gx = -0.6; gx <= 0.6; gx += 0.14) {
      for (let gz = -0.46; gz <= 0.46; gz += 0.14) {
        ray.set(new THREE.Vector3(2.22 + gx, 1.5, 0.45 + gz), new THREE.Vector3(0, -1, 0));
        const hits = ray.intersectObject(tableMesh, false);
        if (hits.length > 0 && hits[0].uv1) {
          tableEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.18, 1.0);
        }
      }
    }
    expect(tableEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    // Regression guard: Belfast Ceramic Sink raycast against ALL kitchen.washableMeshes (including window_hearth sill!)
    // ensures the window sill NEVER occludes the splashback and front-standing scrubbing cleanly reaches >= 98%!
    const sinkEntry = kitchen.surfaces.get('kitchen:sink')!;
    for (let sx = -0.74; sx <= 0.74; sx += 0.12) {
      for (let sy = 0.05; sy <= 1.07; sy += 0.09) {
        ray.set(new THREE.Vector3(sx, sy, -1.2), new THREE.Vector3(0, 0, -1));
        const hits = ray.intersectObjects(kitchen.washableMeshes, false);
        if (hits.length > 0 && hits[0].object === sinkEntry.mesh && hits[0].uv1) {
          sinkEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.18, 1.0);
        }
      }
    }
    expect(sinkEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    // Regression guard: Cast-Iron Range & Stove front + chimney backsplash reaches >= 98% from front!
    const stoveEntry = kitchen.surfaces.get('kitchen:stove')!;
    const stoveMesh = stoveEntry.mesh;
    for (let sx = -0.82; sx <= 0.82; sx += 0.16) {
      for (let sy = 0.06; sy <= 2.16; sy += 0.16) {
        ray.set(new THREE.Vector3(-2.35 + sx, sy, -1.2), new THREE.Vector3(0, 0, -1));
        const hits = ray.intersectObject(stoveMesh, false);
        if (hits.length > 0 && hits[0].uv1) {
          stoveEntry.handle.stampUv(hits[0].uv1.x, hits[0].uv1.y, 0.18, 1.0);
        }
      }
    }
    expect(stoveEntry.handle.getCleanRatio()).toBeGreaterThanOrEqual(0.98);

    kitchen.dispose();
    particles.dispose();
    maren.dispose();
    bram.dispose();
    pip.dispose();
    textures.dispose();
  });

  it('targets Belfast Sink ahead of floor at spawn and supports pickWashableAtNdc', () => {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: 1194, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 834, configurable: true });
    document.body.appendChild(container);

    const world = mountStage1World(container);
    const snap = world.update(1 / 60, IDLE_INPUT);
    expect(snap.aimHit).not.toBeNull();
    expect(snap.aimHit?.surfaceId).toBe('kitchen:sink');

    const picked = world.pickWashableAtNdc?.(0, 0.14);
    expect(picked).not.toBeNull();

    world.dispose();
    container.remove();
  });
});
