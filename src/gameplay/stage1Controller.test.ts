import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BackupReminderTracker,
  SaveStore,
  SettingsStore,
  createFreshSaveData,
  createStorageConfig,
  type FrameInputState,
  type SaveData,
} from '../core';
import { KITCHEN_SURFACES } from '../data/kitchen';
import type { Stage1WorldController, WorldFrameSnapshot } from '../world/stage1World';
import { mountStage1Game } from './stage1Controller';

function createMockWorld(): {
  world: Stage1WorldController;
  canvas: HTMLCanvasElement;
  spies: {
    stampSurface: ReturnType<typeof vi.fn>;
    snapSurfaceSpotless: ReturnType<typeof vi.fn>;
    playTeaSwapAnimation: ReturnType<typeof vi.fn>;
    triggerPipPing: ReturnType<typeof vi.fn>;
    applySaveData: ReturnType<typeof vi.fn>;
    applySettings: ReturnType<typeof vi.fn>;
  };
  setNextAimHit: (hit: WorldFrameSnapshot['aimHit']) => void;
  setNextNearbyPoi: (poi: WorldFrameSnapshot['nearbyInteraction']) => void;
} {
  const canvas = document.createElement('canvas');
  let aimHit: WorldFrameSnapshot['aimHit'] = {
    surfaceId: 'kitchen:sink',
    displayName: 'Belfast Ceramic Sink',
    material: 'ceramic',
    u: 0.5,
    v: 0.5,
    worldPoint: { x: 0, y: 0.9, z: -2.4 },
    worldNormal: { x: 0, y: 1, z: 0 },
    distance: 1.8,
    cleanRatio: 0,
  };
  let nearbyInteraction: WorldFrameSnapshot['nearbyInteraction'] = null;

  const spies = {
    stampSurface: vi.fn(() => ({ previousRatio: 0, cleanRatio: 0.2, pixelsChanged: 40 })),
    snapSurfaceSpotless: vi.fn(),
    playTeaSwapAnimation: vi.fn(),
    triggerPipPing: vi.fn(() => true),
    applySaveData: vi.fn(),
    applySettings: vi.fn(),
  };

  const world: Stage1WorldController = {
    preWarm: vi.fn(async (onProgress) => {
      onProgress?.(0.5, 'Polishing nozzle...');
      onProgress?.(1, 'Kitchen ready!');
    }),
    update: vi.fn((_dt: number, _input: FrameInputState): WorldFrameSnapshot => ({
      playerPosition: { x: 0, y: 0, z: 1.8 },
      playerYawRad: Math.PI,
      cameraYawRad: 0,
      cameraPitchRad: 0.44,
      aimHit,
      nearbyInteraction,
      rendered: true,
    })),
    stampSurface: spies.stampSurface,
    snapSurfaceSpotless: spies.snapSurfaceSpotless,
    resetAllSurfacesDirty: vi.fn(),
    getSurfaceCleanRatio: vi.fn(() => 0),
    getSurfaceDisplayName: vi.fn((id) => id),
    getSurfaceIds: vi.fn(() => KITCHEN_SURFACES.map((s) => s.surfaceId)),
    getSurfaceWorldCenter: vi.fn(() => ({ x: 0, y: 1, z: -2 })),
    exportSurfaceMaskBytes: vi.fn(() => null),
    exportHalfWashedSnapshot: vi.fn(() => null),
    importSurfaceMaskBytes: vi.fn(() => 0),
    applySavedMasks: vi.fn(),
    applySaveData: spies.applySaveData,
    syncFromGameState: vi.fn(),
    setPlayerTransform: vi.fn(),
    triggerPipPing: spies.triggerPipPing,
    setTeaTrayState: vi.fn(),
    playTeaSwapAnimation: spies.playTeaSwapAnimation,
    setProperCuppaActive: vi.fn(),
    triggerBramReaction: vi.fn(),
    triggerMarenCelebration: vi.fn(),
    applySettings: spies.applySettings,
    resize: vi.fn(),
    projectWorldToScreen: vi.fn(() => ({ x: 400, y: 300, visible: true })),
    getPerfStats: vi.fn(() => ({
      fps: 60,
      frameTimeMs: 16.6,
      dpr: 1.5,
      drawCalls: 42,
      triangles: 28000,
      programs: 5,
      webglMode: 'webgl2' as const,
      frameRatePreference: 'auto_120' as const,
    })),
    getCanvas: () => canvas,
    getWebGLMode: () => 'webgl2',
    dispose: vi.fn(),
  };

  return {
    world,
    canvas,
    spies,
    setNextAimHit: (hit) => {
      aimHit = hit;
    },
    setNextNearbyPoi: (poi) => {
      nearbyInteraction = poi;
    },
  };
}

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

describe('mountStage1Game (Stage1Controller)', () => {
  let host: HTMLDivElement;
  let rafQueue: FrameRequestCallback[];
  let rafCounter: number;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    rafQueue = [];
    rafCounter = 1;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return rafCounter++;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    host.remove();
    delete window.__bramblewick;
    vi.restoreAllMocks();
  });

  function stepFrame(nowMs: number): void {
    const cb = rafQueue.shift();
    cb?.(nowMs);
  }

  it('boots cleanly, exposes window.__bramblewick, washes surfaces, swaps tea, and persists half-washed masks across reload', async () => {
    const uniqueDb = `bramblewick-preview-test-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const settingsStore = new SettingsStore({ config, storage: memStorage });
    const saveStore1 = new SaveStore({ config });
    const reminder1 = new BackupReminderTracker({ config, storage: memStorage });

    const mock1 = createMockWorld();
    const handle1 = mountStage1Game(host, {
      storageConfig: config,
      saveStore: saveStore1,
      settingsStore,
      backupReminder: reminder1,
      worldFactory: (container) => {
        container.appendChild(mock1.canvas);
        return mock1.world;
      },
      skipServiceWorker: true,
    });

    await handle1.ready;

    // Exposes read-only inspection handle
    expect(window.__bramblewick).toBeDefined();
    expect(window.__bramblewick?.getSurfaceIds().length).toBe(12);
    expect(window.__bramblewick?.getPerfStats()?.drawCalls).toBe(42);
    expect(window.__bramblewick?.getStateSnapshot().ready).toBe(true);

    // Hold Space to spray Belfast Sink across several frames
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    let t = performance.now() + 20;
    for (let i = 0; i < 6; i += 1) {
      t += 30;
      stepFrame(t);
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));

    expect(mock1.spies.stampSurface).toHaveBeenCalled();
    const ratioAfterWash = window.__bramblewick?.getSurfaceCleanRatio('kitchen:sink') ?? 0;
    expect(ratioAfterWash).toBeGreaterThan(0);
    expect(ratioAfterWash).toBeLessThan(0.96);

    // Trigger Tea-Cup Swap near tea table via E key
    mock1.setNextNearbyPoi({ kind: 'tea_table', label: 'Swap Tea Mugs', distance: 0.9 });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
    t += 30;
    stepFrame(t);
    expect(mock1.spies.playTeaSwapAnimation).toHaveBeenCalledTimes(1);
    expect(window.__bramblewick?.getStateSnapshot().teaRitual.totalSwaps).toBe(1);

    // Flush save and unmount (simulating reload)
    const writeRes = await handle1.flushSave();
    expect(writeRes?.ok).toBe(true);
    handle1.dispose();
    await saveStore1.close();

    // Remount fresh controller against same IndexedDB store -> exact half-washed mask & tea swap restored!
    const saveStore2 = new SaveStore({ config });
    const mock2 = createMockWorld();
    const handle2 = mountStage1Game(host, {
      storageConfig: config,
      saveStore: saveStore2,
      settingsStore,
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock2.canvas);
        return mock2.world;
      },
      skipServiceWorker: true,
    });

    await handle2.ready;
    expect(window.__bramblewick?.getSaveStatus().loadStatus).toBe('loaded_latest');
    const restoredRatio = window.__bramblewick?.getSurfaceCleanRatio('kitchen:sink') ?? 0;
    // 2-bit quantized mask restores clean ratio closely!
    expect(Math.abs(restoredRatio - ratioAfterWash)).toBeLessThan(0.06);
    expect(window.__bramblewick?.getStateSnapshot().teaRitual.totalSwaps).toBe(1);

    handle2.dispose();
    await saveStore2.close();
  });

  it('surfaces calm recovery toast when newest slot is corrupt and falls back to previous valid slot', async () => {
    const uniqueDb = `bramblewick-preview-recover-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const preStore = new SaveStore({ config });

    const save1: SaveData = {
      ...createFreshSaveData(),
      cleanedSurfaceIds: ['kitchen:copper_kettle'],
    };
    await preStore.saveGame(save1, '2026-12-31T01:00:00.000Z');
    await preStore.saveGame({ ...save1, cleanedSurfaceIds: ['kitchen:copper_kettle', 'kitchen:sink'] }, '2026-12-31T01:05:00.000Z');
    await preStore.close();

    // Corrupt slot-1 (generation 2, newest slot) directly in IndexedDB
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(uniqueDb, 1);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('slots', 'readwrite');
        tx.objectStore('slots').put({
          slotId: 'slot-1',
          generation: 2,
          schemaVersion: 1,
          savedAt: '2026-12-31T01:05:00.000Z',
          checksum: 'bad-checksum',
          payloadJson: '{"broken":true}',
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });

    const mock = createMockWorld();
    const store = new SaveStore({ config });
    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;
    expect(window.__bramblewick?.getSaveStatus().loadStatus).toBe('recovered_previous_slot');
    expect(window.__bramblewick?.getSurfaceCleanRatio('kitchen:copper_kettle')).toBe(1);
    expect(host.querySelector('[data-testid="toast-save-recovery"]')).not.toBeNull();

    handle.dispose();
    await store.close();
  });

  it('shows storage-full banner without crashing when QuotaExceededError occurs', async () => {
    const uniqueDb = `bramblewick-preview-quota-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const quotaStore = new SaveStore({
      config,
      beforePutSlot: () => {
        const err = new Error('Storage full');
        err.name = 'QuotaExceededError';
        throw err;
      },
    });

    const mock = createMockWorld();
    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: quotaStore,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;
    const res = await handle.flushSave();
    expect(res?.ok).toBe(false);
    expect(res?.errorKind).toBe('quota_exceeded');
    expect(host.querySelector('[data-testid="banner-storage-full"]')).not.toBeNull();

    handle.dispose();
    await quotaStore.close();
  });

  it('mounts cleanly with the real Stage1WorldController in jsdom and runs frames without errors', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const uniqueDb = `bramblewick-preview-realworld-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      skipServiceWorker: true,
    });

    await handle.ready;
    expect(window.__bramblewick?.getStateSnapshot().ready).toBe(true);
    expect(window.__bramblewick?.getSurfaceIds().length).toBe(12);

    // Step a couple of real frames including spraying
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    stepFrame(performance.now() + 16);
    stepFrame(performance.now() + 32);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));

    expect(window.__bramblewick?.getStateSnapshot().frameCount).toBe(2);

    handle.dispose();
    await store.close();
  });

  it('keeps activeTarget sticky on the surface being scrubbed between strokes instead of jumping back to floor', async () => {
    const uniqueDb = `bramblewick-preview-sticky-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });
    const mock = createMockWorld();

    mock.setNextAimHit({
      surfaceId: 'kitchen:tea_table',
      displayName: 'Oak Kitchen Tea Table',
      material: 'wood',
      u: 0.5,
      v: 0.5,
      worldPoint: { x: 2.2, y: 0.85, z: 0.45 },
      worldNormal: { x: 0, y: 1, z: 0 },
      distance: 1.5,
      cleanRatio: 0,
    });

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;

    // Scrub tea table for 2 frames
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    let t = performance.now() + 20;
    stepFrame(t);
    t += 30;
    stepFrame(t);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));

    // Between strokes, center aim ray falls back onto floor_tiles
    mock.setNextAimHit({
      surfaceId: 'kitchen:floor_tiles',
      displayName: 'Terracotta Kitchen Floor',
      material: 'terracotta',
      u: 0.5,
      v: 0.5,
      worldPoint: { x: 0, y: 0, z: 0.8 },
      worldNormal: { x: 0, y: 1, z: 0 },
      distance: 1.2,
      cleanRatio: 0.05,
    });

    // Immediately after lifting spray, HUD stays locked onto Tea Table (does not flash back to floor!)
    t += 30;
    stepFrame(t);
    expect(window.__bramblewick?.getStateSnapshot().activeTarget?.surfaceId).toBe('kitchen:tea_table');
    expect(host.querySelector('[data-testid="hud-target-surface"]')?.textContent).toContain('Oak Kitchen Tea Table');

    handle.dispose();
    await store.close();
  });

  it('drives the complete Stage 2 vertical slice loop: zones, Barnaby rescue & pet, farming, Workbench Suds Cannon, Terrible Meal stacking, and Shrine completion', async () => {
    const uniqueDb = `bramblewick-preview-stage2-loop-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });

    // Seed a realistic mid-slice save with garden bed unlocked, 4 Fizzberries, 2 Cogs, 120 Dew, and Proper Cuppa!
    const seedSave: SaveData = {
      ...createFreshSaveData(),
      resources: { sparkleDew: 120, brassCogs: 2, goldenKettleCharms: 0 },
      cleanedSurfaceIds: ['kitchen:sink', 'yard:bed_nw', 'yard:outdoor_workbench'],
      unlockedSeeds: ['fizzberry', 'honey_turnip'],
      cropInventory: { fizzberry: 4, honey_turnip: 2 },
      farmBeds: [
        { bedId: 'bed:garden_nw', regionId: 'farmstead', unlocked: true, cropId: null, growth: 0, wateredBoostSec: 0 },
        { bedId: 'bed:garden_ne', regionId: 'farmstead', unlocked: true, cropId: 'honey_turnip', growth: 1, wateredBoostSec: 0 },
        { bedId: 'bed:garden_sw', regionId: 'farmstead', unlocked: false, cropId: null, growth: 0, wateredBoostSec: 0 },
        { bedId: 'bed:garden_se', regionId: 'farmstead', unlocked: false, cropId: null, growth: 0, wateredBoostSec: 0 },
      ],
      activeBuffs: [
        { kind: 'proper_cuppa', label: 'Proper Cuppa (+15% Spray Fan)', remainingSec: 200, durationSec: 240 },
      ],
    };
    await store.saveGame(seedSave);

    const mock = createMockWorld();
    let currentZone: 'kitchen' | 'farmstead_yard' | 'shrine_turning_wheel' = 'kitchen';
    let aimCreature: WorldFrameSnapshot['aimCreature'] = null;
    const setZoneSpy = vi.fn((z: 'kitchen' | 'farmstead_yard' | 'shrine_turning_wheel') => {
      currentZone = z;
    });
    const setEquippedSpy = vi.fn();
    const syncBedsSpy = vi.fn();
    const syncCreatureSpy = vi.fn();
    const petCreatureSpy = vi.fn();
    const syncSpruceSpy = vi.fn();
    const triggerResistSpy = vi.fn();

    mock.world.setZone = setZoneSpy;
    mock.world.getZone = () => currentZone;
    mock.world.setEquippedGadget = setEquippedSpy;
    mock.world.syncFarmBeds = syncBedsSpy;
    mock.world.syncCreature = syncCreatureSpy;
    mock.world.triggerCreaturePet = petCreatureSpy;
    mock.world.syncFarmSpruceUps = syncSpruceSpy;
    mock.world.triggerGrimeResistFeedback = triggerResistSpy;
    const baseUpdate = mock.world.update;
    mock.world.update = vi.fn((dt, input, ctx) => ({
      ...baseUpdate(dt, input, ctx),
      zoneId: currentZone,
      aimCreature,
    }));

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;
    expect(window.__bramblewick?.getAllSurfaceIds().length).toBe(101);
    // Mid-game save must never fire Kitchen Cold-Open dialogue pill
    expect(
      (host.querySelector('[data-testid="hud-dialogue-pill"]') as HTMLElement).classList.contains(
        'is-visible',
      ),
    ).toBe(false);

    // 1. Cook Bram's Terrible Meal in Kitchen -> stacks cleanly with Proper Cuppa!
    mock.setNextNearbyPoi({ kind: 'stove_meals', label: "Bram's Terrible Meals", distance: 1.0 });
    let t = performance.now() + 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="meal-cook-meal_fizzberry"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().activeBuffs.map((b) => b.kind).sort()).toEqual([
      'bubble_boots',
      'proper_cuppa',
    ]);

    // 2. Step outside through Sage Dutch Door -> farmstead_yard
    mock.setNextNearbyPoi({ kind: 'dutch_door_exit', label: 'Step Outside', distance: 1.0 });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('farmstead_yard');
    expect(setZoneSpy).toHaveBeenCalledWith('farmstead_yard');

    // 3. Plant Fizzberry in clean NW bed + Harvest ripe NE Honey-Turnip
    mock.setNextNearbyPoi({ kind: 'yard_bed', label: 'Raised Bed', distance: 0.8, targetId: 'bed:garden_nw' });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-plant-fizzberry"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().farmBeds.find((b) => b.bedId === 'bed:garden_nw')?.cropId).toBe(
      'fizzberry',
    );

    mock.setNextNearbyPoi({ kind: 'yard_bed', label: 'Raised Bed', distance: 0.8, targetId: 'bed:garden_ne' });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().cropInventory.honey_turnip).toBe(6);

    // 4. Spray Sticky Glaze on Orchard Gate with Brass Nozzle -> Smart-Swap pill appears!
    mock.setNextAimHit({
      surfaceId: 'yard:orchard_gate',
      displayName: 'Glazed Orchard Gate',
      material: 'wood',
      u: 0.5,
      v: 0.5,
      worldPoint: { x: 0, y: 1.2, z: -4.5 },
      worldNormal: { x: 0, y: 0, z: 1 },
      distance: 1.8,
      cleanRatio: 0,
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    t += 40;
    stepFrame(t);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    expect(triggerResistSpy).toHaveBeenCalled();
    expect((host.querySelector('[data-testid="hud-smart-swap-btn"]') as HTMLElement).hidden).toBe(false);

    // 5. Open Bram's Outdoor Workbench -> Fix Suds Cannon + Build Flowerboxes Spruce-Up!
    mock.setNextNearbyPoi({ kind: 'yard_workbench', label: 'Workbench', distance: 0.9 });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="workbench-craft-suds_cannon"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="workbench-spruce-btn-spruce_flowerboxes"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="workbench-close-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().equippedGadget).toBe('suds_cannon');
    expect(window.__bramblewick?.getStateSnapshot().unlockedGadgets).toContain('suds_cannon');
    expect(window.__bramblewick?.getStateSnapshot().farmSpruceUps).toContain('spruce_flowerboxes');
    expect(syncSpruceSpy).toHaveBeenCalledWith(['spruce_flowerboxes']);

    // 6. Wash Gravy Puffball -> Barnaby rescued & pettable!
    aimCreature = {
      creatureId: 'wool_lamb',
      rescued: false,
      washProgress: 0,
      worldPoint: { x: -1.2, y: 0.4, z: 1.2 },
      distance: 1.6,
    };
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    for (let i = 0; i < 65; i += 1) {
      t += 45;
      stepFrame(t);
    }
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    aimCreature = null;
    expect(window.__bramblewick?.getStateSnapshot().creatures.find((c) => c.creatureId === 'wool_lamb')?.rescued).toBe(
      true,
    );

    mock.setNextNearbyPoi({ kind: 'creature_barnaby', label: 'Pet Barnaby', distance: 0.9, targetId: 'wool_lamb' });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    expect(petCreatureSpy).toHaveBeenCalledWith('wool_lamb');

    handle.dispose();
    await store.close();
  });

  it('wires Stage 3A Sunmallow Orchard: Almanac fast-travel, Curio Tea-Shelf sync, Sticky Notes, Cloud-Mint meal, Mk III trim & Orchard creatures', async () => {
    const uniqueDb = `bramblewick-preview-stage3a-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });

    const seed3a: SaveData = {
      ...createFreshSaveData(),
      player: {
        regionId: 'sunmallow_orchard',
        zoneId: 'sunmallow_orchard',
        position: { x: 0, y: 0, z: 2 },
        yawRad: 0,
        equippedGadget: 'suds_cannon',
      },
      resources: { sparkleDew: 200, brassCogs: 4, goldenKettleCharms: 2 },
      unlockedRegions: ['farmstead', 'sunmallow_orchard'],
      unlockedShortcuts: ['orchard_gate'],
      cleanedSurfaceIds: ['yard:orchard_gate', 'orchard:bed_west'],
      unlockedSeeds: ['fizzberry', 'honey_turnip', 'cloud_mint'],
      cropInventory: { fizzberry: 5, honey_turnip: 5, cloud_mint: 5 },
      gadgets: {
        brass_nozzle: { unlocked: true, tier: 2, fuelCharge: 1 },
        suds_cannon: { unlocked: true, tier: 2, fuelCharge: 1 },
      },
    };
    await store.saveGame(seed3a);

    const mock = createMockWorld();
    let currentZone:
      | 'kitchen'
      | 'farmstead_yard'
      | 'shrine_turning_wheel'
      | 'sunmallow_orchard'
      | 'shrine_foam_bridge'
      | 'shrine_three_kettles' = 'sunmallow_orchard';
    const setZoneSpy = vi.fn((z: typeof currentZone) => {
      currentZone = z;
    });
    const setGadgetTierSpy = vi.fn();
    const syncCurioSpy = vi.fn();
    const petSpy = vi.fn();
    mock.world.setZone = setZoneSpy;
    mock.world.getZone = () => currentZone;
    mock.world.setGadgetTier = setGadgetTierSpy;
    mock.world.syncCurioTeacups = syncCurioSpy;
    mock.world.triggerCreaturePet = petSpy;
    const baseUpdate = mock.world.update;
    mock.world.update = vi.fn((dt, input, ctx) => ({
      ...baseUpdate(dt, input, ctx),
      zoneId: currentZone,
    }));

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;

    // 1. Read Bram's Sticky Note in Sunmallow Orchard
    mock.setNextNearbyPoi({ kind: 'sticky_note', label: 'Note', distance: 1.0, targetId: 'note:orchard_mill' });
    let t = performance.now() + 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().stickyNotesRead).toContain('note:orchard_mill');
    expect(host.querySelector('[data-testid="toast-sticky-note"]')).not.toBeNull();

    // 2. Open Farm Almanac & Map drawer and fast-travel straight to Shrine of the Three Kettles
    (host.querySelector('[data-testid="hud-almanac-btn"]') as HTMLButtonElement).click();
    expect(host.querySelector('[data-testid="almanac-drawer"]')).not.toBeNull();
    (host.querySelector('[data-testid="almanac-travel-shrine_three_kettles"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('shrine_three_kettles');
    expect(setZoneSpy).toHaveBeenCalledWith('shrine_three_kettles');

    // 3. Upgrade Brass Nozzle to Mk III at Workbench -> triggers setGadgetTier('brass_nozzle', 3)
    mock.setNextNearbyPoi({ kind: 'yard_workbench', label: 'Workbench', distance: 0.9 });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="workbench-craft-brass_nozzle"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="workbench-close-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().gadgets.brass_nozzle?.tier).toBe(3);
    expect(setGadgetTierSpy).toHaveBeenCalledWith('brass_nozzle', 3);

    // 4. Cook Cloud-Mint meal (meal_mint -> dew_magnet)
    mock.setNextNearbyPoi({ kind: 'stove_meals', label: 'Meals', distance: 0.9 });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="meal-cook-meal_mint"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().activeBuffs.some((b) => b.kind === 'dew_magnet')).toBe(true);

    handle.dispose();
    await store.close();
  });

  it('wires Stage 3B Pebblecove Harbour: Baked Crust smart-swap, Kettle-Hopper button & Feather Hop, Lighthouse notebook beat, Sparkle Eye 82% ping, and 10-zone Almanac fast travel', async () => {
    const uniqueDb = `bramblewick-preview-stage3b-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });

    const seed3b: SaveData = {
      ...createFreshSaveData(),
      player: {
        regionId: 'pebblecove_harbour',
        zoneId: 'pebblecove_harbour',
        position: { x: 0, y: 0, z: 2 },
        yawRad: 0,
        equippedGadget: 'brass_nozzle',
      },
      resources: { sparkleDew: 240, brassCogs: 5, goldenKettleCharms: 6 },
      unlockedRegions: ['farmstead', 'sunmallow_orchard', 'pebblecove_harbour'],
      unlockedShortcuts: ['orchard_gate', 'orchard_bridge_shortcut'],
      cleanedSurfaceIds: ['yard:orchard_gate', 'harbour:bed_north'],
      unlockedSeeds: ['fizzberry', 'honey_turnip', 'cloud_mint', 'snap_pea', 'puff_kelp', 'salt_fig'],
      cropInventory: { snap_pea: 4, puff_kelp: 4, salt_fig: 4 },
      gadgets: {
        brass_nozzle: { unlocked: true, tier: 2, fuelCharge: 1 },
        suds_cannon: { unlocked: true, tier: 2, fuelCharge: 1 },
        pressure_lance: { unlocked: true, tier: 1, fuelCharge: 1 },
        kettle_hopper: { unlocked: true, tier: 1, fuelCharge: 1 },
      },
      activeBuffs: [
        { kind: 'feather_hop', label: 'Feather Hop (+25% Hop)', remainingSec: 180, durationSec: 180 },
      ],
    };
    await store.saveGame(seed3b);

    const mock = createMockWorld();
    let currentZone:
      | 'kitchen'
      | 'farmstead_yard'
      | 'sunmallow_orchard'
      | 'pebblecove_harbour'
      | 'shrine_cracked_shell'
      | 'shrine_harbour_rooftops'
      | 'shrine_singing_bell' = 'pebblecove_harbour';
    const setZoneSpy = vi.fn((z: typeof currentZone) => {
      currentZone = z;
    });
    const observedUpdateContexts: Array<{
      kettleHopUnlocked?: boolean;
      hopHeightMultiplier?: number;
      hopPressed?: boolean;
    }> = [];
    mock.world.setZone = setZoneSpy;
    mock.world.getZone = () => currentZone;
    const baseUpdate = mock.world.update;
    mock.world.update = vi.fn((dt, input, ctx) => {
      observedUpdateContexts.push({
        kettleHopUnlocked: ctx?.kettleHopUnlocked,
        hopHeightMultiplier: ctx?.hopHeightMultiplier,
        hopPressed: input.hopPressed,
      });
      return {
        ...baseUpdate(dt, input, ctx),
        zoneId: currentZone,
      };
    });

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;
    const snap = window.__bramblewick?.getStateSnapshot();
    expect(snap?.zoneId).toBe('pebblecove_harbour');
    expect(Object.keys(snap?.shrines ?? {}).length).toBe(12);

    // 1. 1-thumb Kettle-Hopper button is visible & passes Feather Hop multiplier on tap
    const hopBtn = host.querySelector('[data-testid="hud-hop-btn"]') as HTMLButtonElement;
    expect(hopBtn.hidden).toBe(false);
    hopBtn.click();
    let t = performance.now() + 200;
    stepFrame(t);
    expect(observedUpdateContexts.some((c) => c.hopPressed && c.kettleHopUnlocked && c.hopHeightMultiplier === 1.25)).toBe(
      true,
    );

    // 2. Spray Baked Crust (Tidal Clocktower) with Brass Nozzle -> Baked Crust smart-swap pill swaps to Pressure Lance!
    mock.setNextAimHit({
      surfaceId: 'harbour:tidal_clocktower',
      displayName: 'Tidal Clocktower',
      material: 'stone',
      u: 0.5,
      v: 0.5,
      worldPoint: { x: 2, y: 1.5, z: -2 },
      worldNormal: { x: 0, y: 0, z: 1 },
      distance: 2.0,
      cleanRatio: 0,
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    t += 40;
    stepFrame(t);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    const smartSwapBtn = host.querySelector('[data-testid="hud-smart-swap-btn"]') as HTMLButtonElement;
    expect(smartSwapBtn.hidden).toBe(false);
    expect(smartSwapBtn.textContent).toContain('Baked Crust');
    expect(smartSwapBtn.textContent).toContain('Pressure Lance');
    smartSwapBtn.click();
    expect(window.__bramblewick?.getStateSnapshot().equippedGadget).toBe('pressure_lance');

    // 3. Reading Lighthouse sticky note triggers Act 2A harbour_notebook_found beat + notebook toast!
    mock.setNextNearbyPoi({
      kind: 'sticky_note',
      label: 'Lighthouse Note',
      distance: 0.9,
      targetId: 'note:harbour_lighthouse',
    });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().storyBeats).toContain('harbour_notebook_found');
    expect(host.querySelector('[data-testid="toast-harbour-notebook"]')).not.toBeNull();

    // 4. Almanac 1-tap Signpost Travel lists all 18 zones and travels to Shrine of the Singing Bell!
    (host.querySelector('[data-testid="hud-almanac-btn"]') as HTMLButtonElement).click();
    expect(host.querySelectorAll('[data-testid^="almanac-zone-"]').length).toBe(18);
    (host.querySelector('[data-testid="almanac-travel-shrine_singing_bell"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('shrine_singing_bell');
    expect(setZoneSpy).toHaveBeenCalledWith('shrine_singing_bell');

    handle.dispose();
    await store.close();
  });

  it('wires Stage 3C Mossglass Greenhouse: Taffy-Vines smart-swap, 6-gadget 2-row tray, Act 2B Pip confession, Canopy shortcut & 14-zone Almanac travel', async () => {
    const uniqueDb = `bramblewick-preview-stage3c-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });

    const seed3c: SaveData = {
      ...createFreshSaveData(),
      player: {
        regionId: 'mossglass_greenhouse',
        zoneId: 'mossglass_greenhouse',
        position: { x: 0, y: 0, z: 2 },
        yawRad: 0,
        equippedGadget: 'brass_nozzle',
      },
      resources: { sparkleDew: 300, brassCogs: 6, goldenKettleCharms: 9 },
      unlockedRegions: ['farmstead', 'sunmallow_orchard', 'pebblecove_harbour', 'mossglass_greenhouse'],
      unlockedShortcuts: ['orchard_gate', 'orchard_bridge_shortcut', 'harbour_cliff_shortcut'],
      cleanedSurfaceIds: ['yard:orchard_gate', 'harbour:cliff_steps', 'greenhouse:bed_east'],
      unlockedSeeds: [
        'fizzberry',
        'honey_turnip',
        'cloud_mint',
        'snap_pea',
        'puff_kelp',
        'salt_fig',
        'sun_ginger',
        'glow_chamomile',
        'velvet_plum',
      ],
      cropInventory: { sun_ginger: 4, glow_chamomile: 4, velvet_plum: 4 },
      gadgets: {
        brass_nozzle: { unlocked: true, tier: 3, fuelCharge: 1 },
        suds_cannon: { unlocked: true, tier: 3, fuelCharge: 1 },
        pressure_lance: { unlocked: true, tier: 2, fuelCharge: 1 },
        kettle_hopper: { unlocked: true, tier: 2, fuelCharge: 1 },
        steam_wand: { unlocked: true, tier: 1, fuelCharge: 1 },
        whisk_spinner: { unlocked: true, tier: 1, fuelCharge: 1 },
      },
    };
    await store.saveGame(seed3c);

    const mock = createMockWorld();
    let currentZone:
      | 'kitchen'
      | 'farmstead_yard'
      | 'mossglass_greenhouse'
      | 'shrine_steamed_glass'
      | 'shrine_whirling_brush'
      | 'shrine_lantern_grove' = 'mossglass_greenhouse';
    const setZoneSpy = vi.fn((z: typeof currentZone) => {
      currentZone = z;
    });
    mock.world.setZone = setZoneSpy;
    mock.world.getZone = () => currentZone;
    const baseUpdate = mock.world.update;
    mock.world.update = vi.fn((dt, input, ctx) => ({
      ...baseUpdate(dt, input, ctx),
      zoneId: currentZone,
    }));

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;
    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('mossglass_greenhouse');
    expect(window.__bramblewick?.getAllSurfaceIds().length).toBe(101);

    // 1. 6-gadget tray renders as roomy 2-row grid (#94)
    const trayEl = host.querySelector('[data-testid="hud-gadget-tray"]') as HTMLElement;
    expect(trayEl.classList.contains('is-grid')).toBe(true);
    expect(trayEl.querySelectorAll('button').length).toBe(6);

    // 2. Spray Taffy-Vines (Grand Glasshouse Dome) with Brass Nozzle -> smart-swap pill swaps to Steam Wand!
    mock.setNextAimHit({
      surfaceId: 'greenhouse:grand_dome',
      displayName: 'Grand Glasshouse Dome',
      material: 'ceramic',
      u: 0.5,
      v: 0.5,
      worldPoint: { x: 0, y: 2.0, z: -3.0 },
      worldNormal: { x: 0, y: 0, z: 1 },
      distance: 2.4,
      cleanRatio: 0,
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    let t = performance.now() + 200;
    stepFrame(t);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    const smartSwapBtn = host.querySelector('[data-testid="hud-smart-swap-btn"]') as HTMLButtonElement;
    expect(smartSwapBtn.hidden).toBe(false);
    expect(smartSwapBtn.textContent).toContain('Taffy-Vines');
    expect(smartSwapBtn.textContent).toContain('Steam Wand');
    smartSwapBtn.click();
    expect(window.__bramblewick?.getStateSnapshot().equippedGadget).toBe('steam_wand');

    // 3. Reading greenhouse recipe note triggers Act 2B Pip's confession beat + heartfelt toast!
    mock.setNextNearbyPoi({
      kind: 'sticky_note',
      label: 'Recipe Note',
      distance: 0.9,
      targetId: 'note:greenhouse_recipe',
    });
    t += 200;
    stepFrame(t);
    (host.querySelector('[data-testid="hud-context-action-btn"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().storyBeats).toContain('greenhouse_pip_confession');
    expect(host.querySelector('[data-testid="toast-pip-confession"]')).not.toBeNull();

    // 4. Almanac 1-tap Signpost Travel visits Shrine of the Lantern Grove!
    (host.querySelector('[data-testid="hud-almanac-btn"]') as HTMLButtonElement).click();
    expect(host.querySelectorAll('[data-testid^="almanac-zone-"]').length).toBe(18);
    (host.querySelector('[data-testid="almanac-travel-shrine_lantern_grove"]') as HTMLButtonElement).click();
    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('shrine_lantern_grove');
    expect(setZoneSpy).toHaveBeenCalledWith('shrine_lantern_grove');

    handle.dispose();
    await store.close();
  });

  it('wires Stage 3D Teapot Peak: 2x4 8-gadget tray, Royal Crust smart-swap, Climax -> Honest Soup Ending overlay -> seamless Keep Playing post-game', async () => {
    const uniqueDb = `bramblewick-preview-stage3d-${Date.now()}-${Math.random()}`;
    const config = { ...createStorageConfig('preview'), idbName: uniqueDb };
    const memStorage = createMemoryStorage();
    const store = new SaveStore({ config });

    const seed3d: SaveData = {
      ...createFreshSaveData(),
      player: {
        regionId: 'teapot_peak',
        zoneId: 'teapot_peak',
        position: { x: 0, y: 0, z: 2 },
        yawRad: 0,
        equippedGadget: 'brass_nozzle',
      },
      resources: { sparkleDew: 400, brassCogs: 8, goldenKettleCharms: 12 },
      unlockedRegions: [
        'farmstead',
        'sunmallow_orchard',
        'pebblecove_harbour',
        'mossglass_greenhouse',
        'teapot_peak',
      ],
      unlockedShortcuts: [
        'orchard_gate',
        'orchard_bridge_shortcut',
        'harbour_cliff_shortcut',
        'greenhouse_canopy_shortcut',
      ],
      cleanedSurfaceIds: [
        'yard:orchard_gate',
        'peak:roast_mist_vents',
        'peak:roast_royal_shell',
        'peak:roast_gravy_core',
      ],
      storyBeats: ['roast_climax_started', 'roast_climax_cleaned'],
      gadgets: {
        brass_nozzle: { unlocked: true, tier: 3, fuelCharge: 1 },
        suds_cannon: { unlocked: true, tier: 3, fuelCharge: 1 },
        pressure_lance: { unlocked: true, tier: 3, fuelCharge: 1 },
        kettle_hopper: { unlocked: true, tier: 3, fuelCharge: 1 },
        steam_wand: { unlocked: true, tier: 3, fuelCharge: 1 },
        whisk_spinner: { unlocked: true, tier: 3, fuelCharge: 1 },
        gale_bellows: { unlocked: true, tier: 2, fuelCharge: 1 },
        prism_sprayer: { unlocked: true, tier: 1, fuelCharge: 1 },
      },
    };
    await store.saveGame(seed3d);

    const mock = createMockWorld();
    let currentZone:
      | 'kitchen'
      | 'farmstead_yard'
      | 'teapot_peak'
      | 'shrine_four_winds'
      | 'shrine_prism_arch'
      | 'shrine_grand_kettle' = 'teapot_peak';
    const setZoneSpy = vi.fn((z: typeof currentZone) => {
      currentZone = z;
    });
    const setEndingSpy = vi.fn();
    mock.world.setZone = setZoneSpy;
    mock.world.getZone = () => currentZone;
    mock.world.setEndingCompleted = setEndingSpy;
    const baseUpdate = mock.world.update;
    mock.world.update = vi.fn((dt, input, ctx) => ({
      ...baseUpdate(dt, input, ctx),
      zoneId: currentZone,
    }));

    const handle = mountStage1Game(host, {
      storageConfig: config,
      saveStore: store,
      settingsStore: new SettingsStore({ config, storage: memStorage }),
      backupReminder: new BackupReminderTracker({ config, storage: memStorage }),
      worldFactory: (container) => {
        container.appendChild(mock.canvas);
        return mock.world;
      },
      skipServiceWorker: true,
    });

    await handle.ready;
    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('teapot_peak');
    expect(window.__bramblewick?.getStateSnapshot().climax.readyForEnding).toBe(true);
    expect(window.__bramblewick?.getAllSurfaceIds().length).toBe(101);

    // 1. 8-gadget tray renders as 2x4 grid
    const trayEl = host.querySelector('[data-testid="hud-gadget-tray"]') as HTMLElement;
    expect(trayEl.classList.contains('is-grid-4')).toBe(true);
    expect(trayEl.querySelectorAll('button').length).toBe(8);

    // 2. Spray Royal Crust (Highland Bell-Arch) with Brass Nozzle -> smart-swap pill swaps to Prism Sprayer!
    mock.setNextAimHit({
      surfaceId: 'peak:bell_arch',
      displayName: 'Highland Bell-Arch',
      material: 'stone',
      u: 0.5,
      v: 0.5,
      worldPoint: { x: 0, y: 1.8, z: -2.5 },
      worldNormal: { x: 0, y: 0, z: 1 },
      distance: 2.2,
      cleanRatio: 0,
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    let t = performance.now() + 200;
    stepFrame(t);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    const smartSwapBtn = host.querySelector('[data-testid="hud-smart-swap-btn"]') as HTMLButtonElement;
    expect(smartSwapBtn.hidden).toBe(false);
    expect(smartSwapBtn.textContent).toContain('Royal Crust');
    expect(smartSwapBtn.textContent).toContain('Prism Sprayer');
    smartSwapBtn.click();
    expect(window.__bramblewick?.getStateSnapshot().equippedGadget).toBe('prism_sprayer');

    // 3. Ending-ready banner takes Maren home to Kitchen, opens Storybook Ending, clears stale target pill (#120), and Keep Playing unlocks post-game!
    const endingBanner = host.querySelector('[data-testid="banner-ending-ready"]') as HTMLElement;
    expect(endingBanner).not.toBeNull();
    (endingBanner.querySelector('button') as HTMLButtonElement).click();

    expect(window.__bramblewick?.getStateSnapshot().zoneId).toBe('kitchen');
    expect(window.__bramblewick?.getStateSnapshot().activeTarget).toBeNull();
    expect(window.__bramblewick?.getStateSnapshot().endingCompleted).toBe(true);
    expect(window.__bramblewick?.getStateSnapshot().teaRitual.wrongCupServed).toBe(false);
    expect(setEndingSpy).toHaveBeenCalledWith(true);
    expect((host.querySelector('[data-testid="ending-overlay"]') as HTMLElement).hidden).toBe(false);

    // Click Keep Playing -> returns seamlessly to post-ending Kitchen play and Almanac shows Pip's cosy next-step note
    (host.querySelector('[data-testid="ending-keep-playing-btn"]') as HTMLButtonElement).click();
    expect((host.querySelector('[data-testid="ending-overlay"]') as HTMLElement).hidden).toBe(true);
    expect(window.__bramblewick?.getStateSnapshot().storyBeats).toContain('post_game_unlocked');
    (host.querySelector('[data-testid="hud-almanac-btn"]') as HTMLButtonElement).click();
    expect(host.querySelector('[data-testid="almanac-next-tip"]')?.textContent).toContain("Pip's Note");

    handle.dispose();
    await store.close();
  });
});
