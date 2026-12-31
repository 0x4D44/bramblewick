import { describe, expect, it } from 'vitest';
import {
  CREATURES_CATALOG,
  CROPS_CATALOG,
  FARM_SPRUCE_UPS_CATALOG,
  GADGETS_CATALOG,
  MEALS_CATALOG,
  SHRINES_CATALOG,
} from '../data/catalog';
import {
  FARMSTEAD_YARD_SURFACES,
  SHRINE_TURNING_WHEEL_SURFACES,
  STAGE2_ALL_SURFACES,
  STAGE2_BANTER_POOLS,
} from '../data/farmstead';
import { KITCHEN_BANTER_POOLS, KITCHEN_SURFACES } from '../data/kitchen';
import { PERSONAL_DETAILS } from '../data/personal';
import { AMBIENT_WASH_QUIET_MS, GameState, SURFACES_PER_FRESH_TEA_TRAY } from './gameState';
import { DIRTY_PIXEL_THRESHOLD } from './maskCodec';
import { DEFAULT_PLAYER_SETTINGS, type GameEvent } from './types';

describe('GameState deterministic Stage 1 Kitchen washing engine', () => {
  it('washes surfaces via UV stamps, preserves half-washed masks across save/load, and snaps spotless at 96% / 90%', () => {
    const state = new GameState();
    expect(state.getZoneProgress('kitchen').totalCount).toBe(KITCHEN_SURFACES.length);
    expect(state.getZoneProgress('farmstead_yard').totalCount).toBe(FARMSTEAD_YARD_SURFACES.length);
    expect(state.getZoneProgress('shrine_turning_wheel').totalCount).toBe(
      SHRINE_TURNING_WHEEL_SURFACES.length,
    );
    expect(state.getRegionProgress().totalCount).toBe(STAGE2_ALL_SURFACES.length);

    // Paint a clear circle onto the stove (half-washed)
    const hit = state.stampSurface(
      {
        surfaceId: 'kitchen:stove',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.38,
        strength: 1,
        gadgetId: 'brass_nozzle',
      },
      DEFAULT_PLAYER_SETTINGS,
      1000,
    );
    expect(hit.pixelsChanged).toBeGreaterThan(0);
    expect(hit.becameSpotless).toBe(false);
    expect(hit.cleanRatio).toBeGreaterThan(0.2);
    expect(hit.cleanRatio).toBeLessThan(0.6);

    // Serialize & rehydrate -> half-washed mask survives compactly!
    const snapshot = state.toSaveData('2026-12-31T02:45:00Z');
    expect(snapshot.halfWashedMasks).toHaveLength(1);
    expect(snapshot.halfWashedMasks[0].surfaceId).toBe('kitchen:stove');
    expect(snapshot.halfWashedMasks[0].encodedMask.length).toBeLessThan(600);

    const reloaded = new GameState(snapshot);
    expect(Math.abs(reloaded.getSurfaceCleanRatio('kitchen:stove') - hit.cleanRatio)).toBeLessThan(0.02);

    // Wash Assist raises Sparkle Snap threshold from 96% -> 90%
    const assistState = new GameState();
    const bytes = assistState.getSurfaceMaskBytes('kitchen:copper_kettle')!;
    // Mark 91% of pixels spotless (0) and 9% dirty (255)
    const cleanCount = Math.ceil(bytes.length * 0.91);
    bytes.fill(0, 0, cleanCount);
    bytes.fill(255, cleanCount);

    // Without Wash Assist: 91% stays half-washed (below 96%)
    const noAssistRes = assistState.importSurfaceMaskBytes(
      'kitchen:copper_kettle',
      bytes,
      { ...DEFAULT_PLAYER_SETTINGS, washAssist: false },
      2000,
    );
    expect(noAssistRes.becameSpotless).toBe(false);

    // With Wash Assist: 91% immediately snaps spotless!
    const assistRes = assistState.importSurfaceMaskBytes(
      'kitchen:copper_kettle',
      bytes,
      { ...DEFAULT_PLAYER_SETTINGS, washAssist: true },
      2100,
    );
    expect(assistRes.becameSpotless).toBe(true);
    expect(assistState.isSurfaceSpotless('kitchen:copper_kettle')).toBe(true);
    expect(assistState.getResources().sparkleDew).toBe(15);
  });

  it('supports Pip Ping at >=85% clean to pinpoint the exact last dirty patch', () => {
    const state = new GameState();
    expect(state.requestPipPing('kitchen:sink')).toBeNull();

    const bytes = state.getSurfaceMaskBytes('kitchen:sink')!;
    bytes.fill(0);
    // Leave a 20x20 (~9.8%) stubborn smudge in bottom-right corner -> ~90.2% clean (between 85% and 96%)
    for (let y = 44; y < 64; y++) {
      for (let x = 44; x < 64; x++) {
        bytes[y * 64 + x] = 255;
      }
    }
    state.importSurfaceMaskBytes('kitchen:sink', bytes, DEFAULT_PLAYER_SETTINGS, 1000);
    expect(state.getSurfaceCleanRatio('kitchen:sink')).toBeGreaterThan(0.85);
    expect(state.getSurfaceCleanRatio('kitchen:sink')).toBeLessThan(0.96);

    const ping = state.requestPipPing('kitchen:sink');
    expect(ping).not.toBeNull();
    expect(ping!.surfaceId).toBe('kitchen:sink');
    expect(ping!.uv.u).toBeGreaterThan(0.75);
    expect(ping!.uv.v).toBeGreaterThan(0.75);
  });

  it('NEVER emits ambient dialogue while actively spraying or within the 2.5s quiet window', () => {
    const state = new GameState(undefined, undefined, 10_000);
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Player starts spraying and finishes the Belfast Sink while still holding spray
    state.setSprayingState(true, 10_000);
    state.snapSurfaceSpotless('kitchen:sink');

    const dialogueWhileSpraying = events.filter((e) => e.type === 'dialogue_pill');
    expect(dialogueWhileSpraying).toHaveLength(0);
    // Spotless celebration event DOES fire right away for instant audio/sparkle joy!
    expect(events.some((e) => e.type === 'surface_spotless')).toBe(true);

    // Release spray — still inside 2.5s quiet window -> still silent
    state.setSprayingState(false, 11_000);
    state.tick(1.0, 12_000);
    expect(events.filter((e) => e.type === 'dialogue_pill')).toHaveLength(0);

    // Cross the 2.5s quiet window -> queued warm banter pops gently!
    state.tick(1.6, 11_000 + AMBIENT_WASH_QUIET_MS + 100);
    expect(events.filter((e) => e.type === 'dialogue_pill')).toHaveLength(1);
  });

  it('handles Tea-Cup Swap ritual, Proper Cuppa buff stacking, zero-penalty skip & fresh tray refresh', () => {
    const state = new GameState();
    expect(state.getTeaRitual().trayReady).toBe(true);
    expect(state.getTeaRitual().wrongCupServed).toBe(true);

    const swapped = state.swapTeaCups();
    expect(swapped.ok).toBe(true);
    expect(swapped.totalSwaps).toBe(1);
    expect(state.hasBuff('proper_cuppa')).toBe(true);
    expect(state.getTeaRitual().wrongCupServed).toBe(false);
    expect(state.getTeaRitual().trayReady).toBe(false);

    // Cleaning 3 surfaces makes Bram bring a fresh tray cheerfully
    for (let i = 0; i < SURFACES_PER_FRESH_TEA_TRAY; i++) {
      state.snapSurfaceSpotless(KITCHEN_SURFACES[i].surfaceId);
    }
    expect(state.getTeaRitual().trayReady).toBe(true);

    // Drinking without swapping has zero penalty
    const dewBefore = state.getResources().sparkleDew;
    const noSwapLine = state.drinkTeaWithoutSwapping();
    expect(noSwapLine.text.length).toBeGreaterThan(5);
    expect(state.getResources().sparkleDew).toBe(dewBefore);
  });

  it('cycles banter pools without repeats and keeps lines crisp & connected to personal.ts', () => {
    const state = new GameState();
    const seen = new Set<string>();
    const poolLen = KITCHEN_BANTER_POOLS.spotless.length;
    for (let i = 0; i < poolLen; i++) {
      const line = state.nextFromPool('spotless');
      expect(seen.has(line.id)).toBe(false);
      seen.add(line.id);
    }

    // Verify personal.ts details appear in kitchen banter pools
    const allTexts = Object.values(KITCHEN_BANTER_POOLS)
      .flat()
      .map((l) => l.text);
    expect(allTexts.some((t) => t.includes(PERSONAL_DETAILS.herCup.name))).toBe(true);
    expect(allTexts.some((t) => t.includes(PERSONAL_DETAILS.hisCup.shortLabel))).toBe(true);
    expect(allTexts.some((t) => t.includes(PERSONAL_DETAILS.infamousDisaster.name))).toBe(true);
    expect(allTexts.some((t) => t.includes(PERSONAL_DETAILS.aiCatchphrase.primaryLine))).toBe(true);

    // Keep dialogue concise
    for (const text of allTexts) {
      expect(text.length).toBeLessThanOrEqual(110);
    }
  });

  it('snaps scrubbed pixels <= DIRTY_PIXEL_THRESHOLD (42) straight to 0 so no invisible ghost grime stalls progress', () => {
    const state = new GameState();
    // Repeated gentle passes over a region must never leave lingering bytes in [1..42]
    for (let pass = 0; pass < 5; pass++) {
      state.stampSurface(
        {
          surfaceId: 'kitchen:sink',
          u: 0.5,
          v: 0.5,
          radiusUv: 0.35,
          strength: 0.35,
          gadgetId: 'brass_nozzle',
        },
        DEFAULT_PLAYER_SETTINGS,
        1000 + pass * 100,
      );
    }

    const mask = state.getSurfaceMaskBytes('kitchen:sink')!;
    let ghostPixels = 0;
    let cleanPixels = 0;
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 0) cleanPixels++;
      else if (mask[i] <= DIRTY_PIXEL_THRESHOLD) ghostPixels++;
    }
    expect(cleanPixels).toBeGreaterThan(200);
    expect(ghostPixels).toBe(0);
  });

  it('plays through the complete Stage 2 Vertical Slice loop: Wash -> Grow -> Tinker -> Meal -> Barnaby -> Shrine', () => {
    const state = new GameState();
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Verify Stage 2 slice catalogs
    expect(CROPS_CATALOG.map((c) => c.cropId)).toEqual(['fizzberry', 'honey_turnip']);
    expect(GADGETS_CATALOG.map((g) => g.gadgetId)).toEqual(['brass_nozzle', 'suds_cannon']);
    expect(MEALS_CATALOG.map((m) => m.mealId)).toEqual(['meal_fizzberry', 'meal_turnip']);
    expect(CREATURES_CATALOG.map((c) => c.creatureId)).toEqual(['wool_lamb']);
    expect(SHRINES_CATALOG.map((s) => s.shrineId)).toEqual(['shrine_turning_wheel']);
    expect(FARM_SPRUCE_UPS_CATALOG.map((s) => s.spruceId)).toEqual([
      'spruce_flowerboxes',
      'spruce_fairy_lights',
    ]);

    // 1. Kitchen tea swap -> Proper Cuppa
    state.swapTeaCups();
    expect(state.hasBuff('proper_cuppa')).toBe(true);

    // 2. Step out to Farmstead Yard & wash Barnaby (Gravy Puffball -> Woolly Lamb)
    state.setZone('farmstead_yard', { x: 0, y: 0, z: 2 }, 0);
    expect(state.getCurrentZone()).toBe('farmstead_yard');
    expect(state.hasStoryBeat('yard_entered')).toBe(true);

    const lambPart = state.washCreature('wool_lamb', 0.5, 'brass_nozzle', 5000);
    expect(lambPart.becameRescued).toBe(false);
    expect(lambPart.washProgress).toBeCloseTo(0.5, 4);

    const lambDone = state.washCreature('wool_lamb', 0.55, 'brass_nozzle', 5500);
    expect(lambDone.becameRescued).toBe(true);
    expect(state.getCreatureState('wool_lamb')?.rescued).toBe(true);
    expect(state.getUnlockedSeeds()).toContain('fizzberry');

    const petRes = state.petCreature('wool_lamb');
    expect(petRes.ok).toBe(true);
    expect(petRes.timesPetted).toBe(1);
    expect(petRes.dewBonus).toBe(5);

    // 3. Reclaim raised garden beds & workbench -> Grow Fizzberries + Honey-Turnips
    state.snapSurfaceSpotless('yard:bed_nw');
    state.snapSurfaceSpotless('yard:bed_ne');
    state.snapSurfaceSpotless('yard:outdoor_workbench');
    state.snapSurfaceSpotless('yard:duck_pond_rim');
    expect(state.getFarmBed('bed:garden_nw')?.unlocked).toBe(true);
    expect(state.getUnlockedSeeds()).toContain('honey_turnip');

    expect(state.plantCrop('bed:garden_nw', 'fizzberry')).toBe(true);
    expect(state.plantCrop('bed:garden_ne', 'honey_turnip')).toBe(true);

    // Splashing boosts growth 2x (and crops NEVER die even after huge idle time!)
    expect(state.waterFarmBed('bed:garden_nw')).toBe(true);
    expect(state.waterFarmBed('bed:garden_ne')).toBe(true);
    state.tick(35, 40_500);
    expect(state.getFarmBed('bed:garden_nw')?.growth).toBe(1);
    expect(state.getFarmBed('bed:garden_ne')?.growth).toBe(1);

    // Zero death check: wait an extra 3600s -> crops still 100% plump & ready!
    state.tick(3600, 3_640_500);
    expect(state.getFarmBed('bed:garden_nw')?.growth).toBe(1);

    const harvFizz = state.harvestCrop('bed:garden_nw');
    const harvTurnip = state.harvestCrop('bed:garden_ne');
    expect(harvFizz).toEqual({ ok: true, cropId: 'fizzberry', count: 4 });
    expect(harvTurnip).toEqual({ ok: true, cropId: 'honey_turnip', count: 4 });

    // 4. Terrible Meal stacks cleanly with Proper Cuppa!
    state.swapTeaCups();
    const mealRes = state.cookAndEatMeal('meal_fizzberry');
    expect(mealRes.ok).toBe(true);
    expect(state.hasBuff('proper_cuppa')).toBe(true);
    expect(state.hasBuff('bubble_boots')).toBe(true);
    expect(state.getCropCount('fizzberry')).toBe(3);

    // 5. Try spraying Sticky Glaze Orchard Gate with Brass Nozzle -> resists & suggests Suds Cannon!
    const resisted = state.stampSurface(
      {
        surfaceId: 'yard:orchard_gate',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.25,
        strength: 1,
        gadgetId: 'brass_nozzle',
      },
      DEFAULT_PLAYER_SETTINGS,
      3_645_000,
    );
    expect(resisted.resistedByGrimeType).toBe('sticky_glaze');
    expect(resisted.pixelsChanged).toBe(0);
    expect(
      events.some(
        (e) =>
          e.type === 'grime_resisted' &&
          e.grimeType === 'sticky_glaze' &&
          e.suggestedGadget === 'suds_cannon',
      ),
    ).toBe(true);

    // 6. Craft Suds Cannon Mk I at Workbench + unlock a Cosy Farm Spruce-Up
    const craftSuds = state.craftOrUpgradeGadget('suds_cannon');
    expect(craftSuds).toMatchObject({ ok: true, gadgetId: 'suds_cannon', newTier: 1, newlyUnlocked: true });
    expect(state.getPlayerPose().equippedGadget).toBe('suds_cannon');
    expect(state.unlockFarmSpruceUp('spruce_flowerboxes')).toBe(true);
    expect(state.getUnlockedSpruceUps()).toContain('spruce_flowerboxes');

    // 7. Dissolve Sticky Glaze on Orchard Gate with Suds Cannon -> opens shortcut!
    const sudsHit = state.stampSurface(
      {
        surfaceId: 'yard:orchard_gate',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.3,
        strength: 1,
        gadgetId: 'suds_cannon',
      },
      DEFAULT_PLAYER_SETTINGS,
      3_646_000,
    );
    expect(sudsHit.resistedByGrimeType).toBeUndefined();
    expect(sudsHit.pixelsChanged).toBeGreaterThan(0);

    state.snapSurfaceSpotless('yard:orchard_gate');
    expect(state.isShortcutUnlocked('orchard_gate')).toBe(true);

    // 8. Enter Shrine of the Turning Wheel & clean all 4 surfaces -> earn Golden Kettle Charm!
    state.setZone('shrine_turning_wheel', { x: 0, y: 0, z: 3 }, 0);
    state.snapSurfaceSpotless('shrine1:wheel_west');
    state.snapSurfaceSpotless('shrine1:wheel_center');
    state.snapSurfaceSpotless('shrine1:wheel_east');
    expect(state.getShrineProgress('shrine_turning_wheel')?.completed).toBe(false);

    state.snapSurfaceSpotless('shrine1:sluice_arch');
    const shrineProg = state.getShrineProgress('shrine_turning_wheel')!;
    expect(shrineProg.completed).toBe(true);
    expect(shrineProg.cleanSteps).toBe(4);
    expect(state.getResources().goldenKettleCharms).toBe(1);

    // 9. Stage 2 banter lines stay concise
    for (const line of Object.values(STAGE2_BANTER_POOLS).flat()) {
      expect(line.text.length).toBeLessThanOrEqual(110);
    }

    // 10. Full Stage 2 save/reload preserves EVERY subsystem accurately
    const saveV2 = state.toSaveData('2026-12-31T04:00:00Z');
    const rehydrated = new GameState(saveV2);
    expect(rehydrated.getCurrentZone()).toBe('shrine_turning_wheel');
    expect(rehydrated.getCreatureState('wool_lamb')?.rescued).toBe(true);
    expect(rehydrated.getCreatureState('wool_lamb')?.timesPetted).toBe(1);
    expect(rehydrated.getGadgetProgress('suds_cannon')).toMatchObject({ unlocked: true, tier: 1 });
    expect(rehydrated.getUnlockedSpruceUps()).toContain('spruce_flowerboxes');
    expect(rehydrated.isShortcutUnlocked('orchard_gate')).toBe(true);
    expect(rehydrated.getShrineProgress('shrine_turning_wheel')?.completed).toBe(true);
    expect(rehydrated.getResources().goldenKettleCharms).toBe(1);
  });
});
