import { describe, expect, it } from 'vitest';
import {
  CHARM_PERKS_CATALOG,
  CREATURES_CATALOG,
  CROPS_CATALOG,
  CURIO_TEACUPS_CATALOG,
  FARM_SPRUCE_UPS_CATALOG,
  GADGETS_CATALOG,
  HONEST_ENDING_SOUP_MEAL,
  MEALS_CATALOG,
  SHRINES_CATALOG,
  STICKY_NOTES_CATALOG,
} from '../data/catalog';
import {
  FARMSTEAD_YARD_SURFACES,
  SHRINE_TURNING_WHEEL_SURFACES,
  STAGE2_BANTER_POOLS,
} from '../data/farmstead';
import {
  MOSSGLASS_GREENHOUSE_SURFACES,
  SHRINE_LANTERN_GROVE_SURFACES,
  SHRINE_STEAMED_GLASS_SURFACES,
  SHRINE_WHIRLING_BRUSH_SURFACES,
  STAGE3C_BANTER_POOLS,
} from '../data/greenhouse';
import {
  ENDING_STORY_PAGES,
  SHRINE_FOUR_WINDS_SURFACES,
  SHRINE_GRAND_KETTLE_SURFACES,
  SHRINE_PRISM_ARCH_SURFACES,
  STAGE3D_ALL_SURFACES,
  STAGE3D_BANTER_POOLS,
  TEAPOT_PEAK_SURFACES,
} from '../data/peak';
import {
  PEBBLECOVE_HARBOUR_SURFACES,
  SHRINE_CRACKED_SHELL_SURFACES,
  SHRINE_HARBOUR_ROOFTOPS_SURFACES,
  SHRINE_SINGING_BELL_SURFACES,
  STAGE3B_BANTER_POOLS,
} from '../data/harbour';
import { KITCHEN_BANTER_POOLS, KITCHEN_SURFACES } from '../data/kitchen';
import {
  SHRINE_FOAM_BRIDGE_SURFACES,
  SHRINE_THREE_KETTLES_SURFACES,
  STAGE3A_BANTER_POOLS,
  SUNMALLOW_ORCHARD_SURFACES,
} from '../data/orchard';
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
    expect(state.getZoneProgress('sunmallow_orchard').totalCount).toBe(
      SUNMALLOW_ORCHARD_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_foam_bridge').totalCount).toBe(
      SHRINE_FOAM_BRIDGE_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_three_kettles').totalCount).toBe(
      SHRINE_THREE_KETTLES_SURFACES.length,
    );
    expect(state.getZoneProgress('pebblecove_harbour').totalCount).toBe(
      PEBBLECOVE_HARBOUR_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_cracked_shell').totalCount).toBe(
      SHRINE_CRACKED_SHELL_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_harbour_rooftops').totalCount).toBe(
      SHRINE_HARBOUR_ROOFTOPS_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_singing_bell').totalCount).toBe(
      SHRINE_SINGING_BELL_SURFACES.length,
    );
    expect(state.getZoneProgress('mossglass_greenhouse').totalCount).toBe(
      MOSSGLASS_GREENHOUSE_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_steamed_glass').totalCount).toBe(
      SHRINE_STEAMED_GLASS_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_whirling_brush').totalCount).toBe(
      SHRINE_WHIRLING_BRUSH_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_lantern_grove').totalCount).toBe(
      SHRINE_LANTERN_GROVE_SURFACES.length,
    );
    expect(state.getZoneProgress('teapot_peak').totalCount).toBe(TEAPOT_PEAK_SURFACES.length);
    expect(state.getZoneProgress('shrine_four_winds').totalCount).toBe(
      SHRINE_FOUR_WINDS_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_prism_arch').totalCount).toBe(
      SHRINE_PRISM_ARCH_SURFACES.length,
    );
    expect(state.getZoneProgress('shrine_grand_kettle').totalCount).toBe(
      SHRINE_GRAND_KETTLE_SURFACES.length,
    );
    expect(state.getRegionProgress().totalCount).toBe(STAGE3D_ALL_SURFACES.length);
    expect(STAGE3D_ALL_SURFACES).toHaveLength(101);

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

    // Verify complete full-island catalogs (Regions 1-4: 12 crops, 8 gadgets, 12 meals, 16 creatures, 12 shrines, 12 curios, 12 notes, 8 spruce-ups)
    expect(CROPS_CATALOG.map((c) => c.cropId)).toEqual([
      'fizzberry',
      'honey_turnip',
      'cloud_mint',
      'snap_pea',
      'puff_kelp',
      'salt_fig',
      'sun_ginger',
      'glow_chamomile',
      'velvet_plum',
      'frost_leek',
      'cloud_oat',
      'star_rhubarb',
    ]);
    expect(GADGETS_CATALOG.map((g) => g.gadgetId)).toEqual([
      'brass_nozzle',
      'suds_cannon',
      'pressure_lance',
      'kettle_hopper',
      'steam_wand',
      'whisk_spinner',
      'gale_bellows',
      'prism_sprayer',
    ]);
    expect(MEALS_CATALOG.map((m) => m.mealId)).toEqual([
      'meal_fizzberry',
      'meal_turnip',
      'meal_mint',
      'meal_pea',
      'meal_kelp',
      'meal_fig',
      'meal_ginger',
      'meal_chamomile',
      'meal_plum',
      'meal_leek',
      'meal_oat',
      'meal_rhubarb',
    ]);
    expect(HONEST_ENDING_SOUP_MEAL.mealId).toBe('meal_honest_soup');
    expect(CREATURES_CATALOG).toHaveLength(16);
    expect(SHRINES_CATALOG).toHaveLength(12);
    expect(CURIO_TEACUPS_CATALOG).toHaveLength(12);
    expect(STICKY_NOTES_CATALOG).toHaveLength(12);
    expect(CHARM_PERKS_CATALOG).toHaveLength(4);
    expect(FARM_SPRUCE_UPS_CATALOG).toHaveLength(8);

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

  it('plays through Stage 3A Sunmallow Orchard: curios, creatures 2-4, cloud_mint, Mk III upgrades, shrines 2-3 & 3-charm perk', () => {
    const state = new GameState();
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Unlock Orchard via Gate + give Suds Cannon Mk I via normal progression
    state.snapSurfaceSpotless('yard:bed_nw');
    state.snapSurfaceSpotless('yard:bed_ne');
    state.snapSurfaceSpotless('yard:outdoor_workbench');
    state.snapSurfaceSpotless('yard:duck_pond_rim');
    state.plantCrop('bed:garden_nw', 'fizzberry');
    state.plantCrop('bed:garden_ne', 'honey_turnip');
    state.tick(70, 70_000);
    state.harvestCrop('bed:garden_nw');
    state.harvestCrop('bed:garden_ne');
    expect(state.craftOrUpgradeGadget('suds_cannon').ok).toBe(true);
    state.snapSurfaceSpotless('yard:orchard_gate');

    // Enter Sunmallow Orchard
    state.setZone('sunmallow_orchard', { x: 0, y: 0, z: 4 }, 0);
    expect(state.getCurrentZone()).toBe('sunmallow_orchard');
    expect(state.isZoneFastTravelUnlocked('sunmallow_orchard')).toBe(true);

    // Wash all 3 Porcelain Curio Teacups -> recorded in curioTeacupsFound
    state.snapSurfaceSpotless('orchard:curio_waterfall');
    state.snapSurfaceSpotless('orchard:curio_millwall');
    state.snapSurfaceSpotless('orchard:curio_arbour');
    expect(state.getCurioTeacupsFound()).toEqual([
      'curio:orchard_blossom',
      'curio:orchard_honeycomb',
      'curio:orchard_lavender',
    ]);

    // Read Bram's sticky notes
    const note = state.readStickyNote('note:orchard_anniversary');
    expect(note?.title).toContain('Shopping List');
    expect(state.getStickyNotesRead()).toEqual(['note:orchard_anniversary']);

    // Sticky-Glaze creatures resist plain Brass Nozzle and clean cleanly with Suds Cannon!
    const resistPiglet = state.washCreature('hedge_piglet', 0.5, 'brass_nozzle', 75_000);
    expect(resistPiglet.resistedByGrimeType).toBe('sticky_glaze');
    expect(resistPiglet.suggestedGadget).toBe('suds_cannon');

    expect(state.washCreature('speckled_hen', 1.0, 'brass_nozzle', 76_000).becameRescued).toBe(true);
    expect(state.washCreature('hedge_piglet', 1.0, 'suds_cannon', 77_000).becameRescued).toBe(true);
    expect(state.washCreature('orchard_bunny', 1.0, 'suds_cannon', 78_000).becameRescued).toBe(true);
    expect(state.petCreature('orchard_bunny').ok).toBe(true);

    // Grow & harvest Cloud-Mint on Orchard Terrace beds -> taste meal_mint (Dew Magnet)
    state.snapSurfaceSpotless('orchard:bed_west');
    state.snapSurfaceSpotless('orchard:bed_east');
    expect(state.plantCrop('bed:orchard_west', 'cloud_mint')).toBe(true);
    expect(state.plantCrop('bed:orchard_east', 'cloud_mint')).toBe(true);
    state.tick(55, 133_000);
    expect(state.harvestCrop('bed:orchard_west')).toEqual({ ok: true, cropId: 'cloud_mint', count: 4 });
    expect(state.harvestCrop('bed:orchard_east')).toEqual({ ok: true, cropId: 'cloud_mint', count: 4 });

    state.swapTeaCups();
    const mintMeal = state.cookAndEatMeal('meal_mint');
    expect(mintMeal.ok).toBe(true);
    expect(state.hasBuff('proper_cuppa')).toBe(true);
    expect(state.hasBuff('dew_magnet')).toBe(true);

    // Restore all 4 Hero Orchard Landmarks -> unlocks shortcut + Act 1 orchard_restored beat!
    state.snapSurfaceSpotless('orchard:waterwheel_mill');
    state.snapSurfaceSpotless('orchard:cider_press');
    state.snapSurfaceSpotless('orchard:honeybee_pergola');
    state.snapSurfaceSpotless('orchard:old_stone_bridge');
    expect(state.isShortcutUnlocked('orchard_bridge_shortcut')).toBe(true);
    expect(state.hasStoryBeat('orchard_restored')).toBe(true);

    // Upgrade Brass Nozzle Mk I -> Mk II -> Mk III using Honey-Turnips + Cloud-Mint!
    state.plantCrop('bed:garden_ne', 'honey_turnip');
    state.plantCrop('bed:orchard_west', 'honey_turnip');
    state.tick(65, 198_000);
    state.harvestCrop('bed:garden_ne');
    state.harvestCrop('bed:orchard_west');
    expect(state.craftOrUpgradeGadget('brass_nozzle')).toMatchObject({ ok: true, newTier: 2 });
    expect(state.craftOrUpgradeGadget('brass_nozzle')).toMatchObject({ ok: true, newTier: 3 });

    // Complete all 3 Orchard Shrines -> 3 Golden Kettle Charms -> unlocks Copper Polish passive perk!
    for (const sid of [
      'shrine1:wheel_west',
      'shrine1:wheel_center',
      'shrine1:wheel_east',
      'shrine1:sluice_arch',
      'shrine2:buoy_west',
      'shrine2:buoy_east',
      'shrine2:foam_chimes',
      'shrine3:kettle_low',
      'shrine3:kettle_mid',
      'shrine3:kettle_high',
    ]) {
      state.snapSurfaceSpotless(sid);
    }
    expect(state.getResources().goldenKettleCharms).toBe(3);
    expect(
      events.some((e) => e.type === 'charm_perk_unlocked' && e.perkId === 'copper_polish'),
    ).toBe(true);
    expect(state.getActiveCharmPerks().find((p) => p.id === 'copper_polish')?.unlocked).toBe(true);

    // Verify Almanac Summary snapshot
    const almanac = state.getAlmanacSummary();
    expect(almanac.curiosFoundCount).toBe(3);
    expect(almanac.completedShrinesCount).toBe(3);
    expect(almanac.rescuedCreaturesCount).toBe(3);
    expect(almanac.goldenKettleCharms).toBe(3);
    expect(almanac.stickyNotesReadCount).toBe(1);

    // Stage 3A banter lines stay concise
    for (const line of Object.values(STAGE3A_BANTER_POOLS).flat()) {
      expect(line.text.length).toBeLessThanOrEqual(110);
    }
  });

  it('plays through Stage 3B Pebblecove Harbour: baked_crust, Pressure Lance, Kettle Hopper, Creatures 5-8, Shrines 4-6 & 6-Charm Sunny Reservoir', () => {
    const state = new GameState();
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Unlock Harbour via Orchard bridge shortcut
    state.snapSurfaceSpotless('orchard:old_stone_bridge');
    expect(state.isZoneFastTravelUnlocked('pebblecove_harbour')).toBe(true);
    state.setZone('pebblecove_harbour', { x: 0, y: 0, z: 4 }, 0);

    // Baked Crust resists both brass_nozzle and suds_cannon -> suggests pressure_lance!
    const resistCrust = state.stampSurface(
      {
        surfaceId: 'harbour:tidal_clocktower',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.25,
        strength: 1,
        gadgetId: 'brass_nozzle',
      },
      DEFAULT_PLAYER_SETTINGS,
      5000,
    );
    expect(resistCrust.resistedByGrimeType).toBe('baked_crust');
    expect(
      events.some(
        (e) =>
          e.type === 'grime_resisted' &&
          e.grimeType === 'baked_crust' &&
          e.suggestedGadget === 'pressure_lance',
      ),
    ).toBe(true);

    // Reclaim coastal beds + boathouse -> grow Snap-Peas & Puff-Kelp -> craft Pressure Lance & Kettle Hopper!
    state.snapSurfaceSpotless('harbour:boathouse');
    state.snapSurfaceSpotless('harbour:bed_north');
    state.snapSurfaceSpotless('harbour:bed_south');
    state.snapSurfaceSpotless('orchard:waterwheel_mill'); // extra cogs & dew
    expect(state.plantCrop('bed:harbour_north', 'snap_pea')).toBe(true);
    expect(state.plantCrop('bed:harbour_south', 'puff_kelp')).toBe(true);
    state.tick(80, 85_000);
    expect(state.harvestCrop('bed:harbour_north')).toEqual({ ok: true, cropId: 'snap_pea', count: 4 });
    expect(state.harvestCrop('bed:harbour_south')).toEqual({ ok: true, cropId: 'puff_kelp', count: 4 });

    expect(state.craftOrUpgradeGadget('pressure_lance')).toMatchObject({
      ok: true,
      gadgetId: 'pressure_lance',
      newTier: 1,
      newlyUnlocked: true,
    });
    expect(state.craftOrUpgradeGadget('kettle_hopper')).toMatchObject({
      ok: true,
      gadgetId: 'kettle_hopper',
      newTier: 1,
      newlyUnlocked: true,
    });

    // Pressure Lance cracks Baked Crust cleanly!
    const crackHit = state.stampSurface(
      {
        surfaceId: 'harbour:tidal_clocktower',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.28,
        strength: 1,
        gadgetId: 'pressure_lance',
      },
      DEFAULT_PLAYER_SETTINGS,
      90_000,
    );
    expect(crackHit.resistedByGrimeType).toBeUndefined();
    expect(crackHit.pixelsChanged).toBeGreaterThan(0);

    // Wash Creatures #5-8 (Mackerel, Pebble, Crumpet, Salty)
    expect(state.washCreature('harbour_seal', 0.5, 'brass_nozzle', 91_000).resistedByGrimeType).toBe('baked_crust');
    expect(state.washCreature('harbour_seal', 1.0, 'pressure_lance', 92_000).becameRescued).toBe(true);
    expect(state.washCreature('puffin_chick', 1.0, 'brass_nozzle', 93_000).becameRescued).toBe(true);
    expect(state.washCreature('teacup_crab', 1.0, 'pressure_lance', 94_000).becameRescued).toBe(true);
    expect(state.washCreature('coastal_otter', 1.0, 'kettle_hopper', 95_000).becameRescued).toBe(true);
    expect(state.petCreature('teacup_crab').ok).toBe(true);

    // Restore Harbour landmarks + Lighthouse -> triggers Act 2A beats & Cliff Steps shortcut!
    state.snapSurfaceSpotless('harbour:tidal_clocktower');
    state.snapSurfaceSpotless('harbour:conservatory');
    state.snapSurfaceSpotless('harbour:lighthouse');
    state.snapSurfaceSpotless('harbour:cliff_steps');
    expect(state.hasStoryBeat('harbour_notebook_found')).toBe(true);
    expect(state.hasStoryBeat('harbour_restored')).toBe(true);
    expect(state.isShortcutUnlocked('harbour_cliff_shortcut')).toBe(true);

    // Collect Curios #4-6 + unlock new Farm Spruce-Ups
    state.snapSurfaceSpotless('harbour:curio_pier');
    state.snapSurfaceSpotless('harbour:curio_lighthouse');
    state.snapSurfaceSpotless('harbour:curio_tidepool');
    expect(state.getCurioTeacupsFound()).toContain('curio:harbour_beacon');
    expect(state.unlockFarmSpruceUp('spruce_pond_stones')).toBe(true);

    // Complete Shrines 1-6 -> 6 Golden Kettle Charms -> Sunny Reservoir (+50% buff length!)
    for (const sid of [
      'shrine1:wheel_west', 'shrine1:wheel_center', 'shrine1:wheel_east', 'shrine1:sluice_arch',
      'shrine2:buoy_west', 'shrine2:buoy_east', 'shrine2:foam_chimes',
      'shrine3:kettle_low', 'shrine3:kettle_mid', 'shrine3:kettle_high',
      'shrine4:weight_west', 'shrine4:weight_east', 'shrine4:drawbridge_latch',
      'shrine5:chime_low', 'shrine5:chime_mid', 'shrine5:chime_high',
      'shrine6:tower_base', 'shrine6:tower_balcony', 'shrine6:brass_fogbell',
    ]) {
      state.snapSurfaceSpotless(sid);
    }
    expect(state.getResources().goldenKettleCharms).toBe(6);
    expect(state.getActiveCharmPerks().find((p) => p.id === 'sunny_reservoir')?.unlocked).toBe(true);

    // Verify Sunny Reservoir +50% buff duration & meal_fig Sparkle Eye (82% Pip Ping!)
    const tea = state.swapTeaCups();
    expect(tea.buff.durationSec).toBe(360); // 240 * 1.5!

    state.plantCrop('bed:harbour_north', 'salt_fig');
    state.tick(85, 180_000);
    state.harvestCrop('bed:harbour_north');
    const figMeal = state.cookAndEatMeal('meal_fig');
    expect(figMeal.ok).toBe(true);
    expect(figMeal.buff?.durationSec).toBe(270); // 180 * 1.5!
    expect(state.getPipPingThreshold()).toBe(0.82);
    expect(state.hasBuff('proper_cuppa')).toBe(true);
    expect(state.hasBuff('sparkle_eye')).toBe(true);

    // Stage 3B banter lines stay concise
    for (const line of Object.values(STAGE3B_BANTER_POOLS).flat()) {
      expect(line.text.length).toBeLessThanOrEqual(110);
    }
  });

  it('plays through Stage 3C Mossglass Greenhouse: taffy_vine, Steam Wand, Whisk Spinner, Creatures 9-12, Shrines 7-9 & 9-Charm Gentle Glow', () => {
    const state = new GameState();
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Unlock Greenhouse via Harbour Cliff shortcut
    state.snapSurfaceSpotless('harbour:cliff_steps');
    expect(state.isZoneFastTravelUnlocked('mossglass_greenhouse')).toBe(true);
    state.setZone('mossglass_greenhouse', { x: 0, y: 0, z: 4 }, 0);

    // Taffy-Vine resists plain Brass Nozzle -> suggests steam_wand!
    const resistVine = state.stampSurface(
      {
        surfaceId: 'greenhouse:grand_dome',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.25,
        strength: 1,
        gadgetId: 'brass_nozzle',
      },
      DEFAULT_PLAYER_SETTINGS,
      5000,
    );
    expect(resistVine.resistedByGrimeType).toBe('taffy_vine');
    expect(
      events.some(
        (e) =>
          e.type === 'grime_resisted' &&
          e.grimeType === 'taffy_vine' &&
          e.suggestedGadget === 'steam_wand',
      ),
    ).toBe(true);

    // Reclaim Greenhouse exotic beds & Fern Pavilion -> grow Sun-Ginger & Glow-Chamomile -> craft Steam Wand & Whisk Spinner!
    state.snapSurfaceSpotless('greenhouse:fern_pavilion');
    state.snapSurfaceSpotless('greenhouse:bed_east');
    state.snapSurfaceSpotless('greenhouse:bed_west');
    state.snapSurfaceSpotless('harbour:lighthouse'); // extra dew & cogs
    expect(state.plantCrop('bed:greenhouse_east', 'sun_ginger')).toBe(true);
    expect(state.plantCrop('bed:greenhouse_west', 'glow_chamomile')).toBe(true);
    state.tick(90, 95_000);
    expect(state.harvestCrop('bed:greenhouse_east')).toEqual({ ok: true, cropId: 'sun_ginger', count: 4 });
    expect(state.harvestCrop('bed:greenhouse_west')).toEqual({
      ok: true,
      cropId: 'glow_chamomile',
      count: 4,
    });

    expect(state.craftOrUpgradeGadget('steam_wand')).toMatchObject({
      ok: true,
      gadgetId: 'steam_wand',
      newTier: 1,
      newlyUnlocked: true,
    });
    expect(state.craftOrUpgradeGadget('whisk_spinner')).toMatchObject({
      ok: true,
      gadgetId: 'whisk_spinner',
      newTier: 1,
      newlyUnlocked: true,
    });

    // Steam Wand melts Taffy-Vines cleanly!
    const meltHit = state.stampSurface(
      {
        surfaceId: 'greenhouse:grand_dome',
        u: 0.5,
        v: 0.5,
        radiusUv: 0.25,
        strength: 1,
        gadgetId: 'steam_wand',
      },
      DEFAULT_PLAYER_SETTINGS,
      100_000,
    );
    expect(meltHit.resistedByGrimeType).toBeUndefined();
    expect(meltHit.pixelsChanged).toBeGreaterThan(0);

    // Wash Creatures #9-12 (Biscuit, Russet, Teacosy, Marmalade)
    expect(state.washCreature('barn_owlet', 0.5, 'brass_nozzle', 101_000).resistedByGrimeType).toBe(
      'taffy_vine',
    );
    expect(state.washCreature('barn_owlet', 1.0, 'steam_wand', 102_000).becameRescued).toBe(true);
    expect(state.washCreature('red_squirrel', 1.0, 'whisk_spinner', 103_000).becameRescued).toBe(true);
    expect(state.washCreature('moss_tortoise', 1.0, 'brass_nozzle', 104_000).becameRescued).toBe(true);
    expect(state.washCreature('woodland_fox', 1.0, 'steam_wand', 105_000).becameRescued).toBe(true);

    // Restore Greenhouse landmarks -> triggers Pip confession + Canopy shortcut + greenhouse_restored!
    state.snapSurfaceSpotless('greenhouse:grand_dome');
    state.snapSurfaceSpotless('greenhouse:clockwork_apiary');
    state.snapSurfaceSpotless('greenhouse:canopy_ropeway');
    expect(state.hasStoryBeat('greenhouse_pip_confession')).toBe(true);
    expect(state.hasStoryBeat('greenhouse_restored')).toBe(true);
    expect(state.isShortcutUnlocked('greenhouse_canopy_shortcut')).toBe(true);

    // Complete Shrines 1-9 -> 9 Golden Kettle Charms -> Gentle Glow perk!
    for (const sid of [
      'shrine1:wheel_west', 'shrine1:wheel_center', 'shrine1:wheel_east', 'shrine1:sluice_arch',
      'shrine2:buoy_west', 'shrine2:buoy_east', 'shrine2:foam_chimes',
      'shrine3:kettle_low', 'shrine3:kettle_mid', 'shrine3:kettle_high',
      'shrine4:weight_west', 'shrine4:weight_east', 'shrine4:drawbridge_latch',
      'shrine5:chime_low', 'shrine5:chime_mid', 'shrine5:chime_high',
      'shrine6:tower_base', 'shrine6:tower_balcony', 'shrine6:brass_fogbell',
      'shrine7:shutter_west', 'shrine7:shutter_east', 'shrine7:prism_pedestal',
      'shrine8:mosaic_outer', 'shrine8:mosaic_middle', 'shrine8:mosaic_center',
      'shrine9:geyser_north', 'shrine9:geyser_south', 'shrine9:lantern_arch',
    ]) {
      state.snapSurfaceSpotless(sid);
    }
    expect(state.getResources().goldenKettleCharms).toBe(9);
    expect(state.getActiveCharmPerks().find((p) => p.id === 'gentle_glow')?.unlocked).toBe(true);
    expect(
      events.some((e) => e.type === 'charm_perk_unlocked' && e.perkId === 'gentle_glow'),
    ).toBe(true);

    // Verify Warm Glow meal halves remaining grow time on water splash!
    state.swapTeaCups();
    expect(state.cookAndEatMeal('meal_ginger').ok).toBe(true);
    expect(state.plantCrop('bed:greenhouse_east', 'velvet_plum')).toBe(true);
    expect(state.waterFarmBed('bed:greenhouse_east')).toBe(true);
    expect(state.getFarmBed('bed:greenhouse_east')?.growth).toBeCloseTo(0.5, 4);

    // Stage 3C banter lines stay concise
    for (const line of Object.values(STAGE3C_BANTER_POOLS).flat()) {
      expect(line.text.length).toBeLessThanOrEqual(118);
    }
  });

  it('plays through Stage 3D Teapot Peak: royal_crust, Gale Bellows, Prism Sprayer, Creatures 13-16, Shrines 10-12, 3-Phase Climax & Heartfelt Ending', () => {
    const state = new GameState();
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Unlock Teapot Peak via Greenhouse Canopy shortcut
    state.snapSurfaceSpotless('greenhouse:canopy_ropeway');
    expect(state.isZoneFastTravelUnlocked('teapot_peak')).toBe(true);
    state.setZone('teapot_peak', { x: 0, y: 0, z: 4 }, 0);
    expect(state.getCurrentZone()).toBe('teapot_peak');

    // Royal Crust resists Brass Nozzle, Pressure Lance & Steam Wand -> suggests prism_sprayer!
    for (const gid of ['brass_nozzle', 'pressure_lance', 'steam_wand'] as const) {
      const resist = state.stampSurface(
        {
          surfaceId: 'peak:bell_arch',
          u: 0.5,
          v: 0.5,
          radiusUv: 0.25,
          strength: 1,
          gadgetId: gid,
        },
        DEFAULT_PLAYER_SETTINGS,
        5000,
      );
      expect(resist.resistedByGrimeType).toBe('royal_crust');
    }
    expect(
      events.some(
        (e) =>
          e.type === 'grime_resisted' &&
          e.grimeType === 'royal_crust' &&
          e.suggestedGadget === 'prism_sprayer',
      ),
    ).toBe(true);

    // Reclaim Alpine Terrace, Wool Windmills & beds -> clears peak mist & unlocks frost_leek, cloud_oat, star_rhubarb
    state.snapSurfaceSpotless('peak:alpine_terrace');
    state.snapSurfaceSpotless('peak:wool_windmills');
    state.snapSurfaceSpotless('peak:bed_west');
    state.snapSurfaceSpotless('peak:bed_east');
    state.snapSurfaceSpotless('harbour:lighthouse'); // extra cogs & dew
    state.snapSurfaceSpotless('greenhouse:grand_dome');
    expect(state.hasStoryBeat('peak_mist_cleared')).toBe(true);
    expect(state.getUnlockedSeeds()).toContain('frost_leek');
    expect(state.getUnlockedSeeds()).toContain('cloud_oat');
    expect(state.getUnlockedSeeds()).toContain('star_rhubarb');

    // Grow & harvest Cloud-Oats + Star-Rhubarb -> craft Gale-Bellows Dryer & Rainbow Prism Sprayer!
    expect(state.plantCrop('bed:peak_west', 'cloud_oat')).toBe(true);
    expect(state.plantCrop('bed:peak_east', 'star_rhubarb')).toBe(true);
    state.tick(115, 120_000);
    expect(state.harvestCrop('bed:peak_west')).toEqual({ ok: true, cropId: 'cloud_oat', count: 4 });
    expect(state.harvestCrop('bed:peak_east')).toEqual({ ok: true, cropId: 'star_rhubarb', count: 4 });

    expect(state.craftOrUpgradeGadget('gale_bellows')).toMatchObject({
      ok: true,
      gadgetId: 'gale_bellows',
      newTier: 1,
      newlyUnlocked: true,
    });
    expect(state.craftOrUpgradeGadget('prism_sprayer')).toMatchObject({
      ok: true,
      gadgetId: 'prism_sprayer',
      newTier: 1,
      newlyUnlocked: true,
    });

    // Rainbow Prism Sprayer melts EVERY grime type including Royal Crust, Baked Crust & Taffy-Vine!
    for (const sid of ['peak:bell_arch', 'peak:bakery_hearth', 'greenhouse:clockwork_apiary']) {
      const hit = state.stampSurface(
        {
          surfaceId: sid,
          u: 0.5,
          v: 0.5,
          radiusUv: 0.25,
          strength: 1,
          gadgetId: 'prism_sprayer',
        },
        DEFAULT_PLAYER_SETTINGS,
        110_000,
      );
      expect(hit.resistedByGrimeType).toBeUndefined();
      expect(hit.pixelsChanged).toBeGreaterThan(0);
    }

    // Spotless Snap meal (meal_leek) lowers snap threshold by 5% (96% -> 91%, Wash Assist 90% -> 85%)!
    expect(state.plantCrop('bed:peak_west', 'frost_leek')).toBe(true);
    state.tick(90, 200_000);
    state.harvestCrop('bed:peak_west');
    expect(state.cookAndEatMeal('meal_leek').ok).toBe(true);
    expect(state.getSpotlessThreshold(DEFAULT_PLAYER_SETTINGS)).toBeCloseTo(0.91, 4);
    expect(
      state.getSpotlessThreshold({ ...DEFAULT_PLAYER_SETTINGS, washAssist: true }),
    ).toBeCloseTo(0.85, 4);

    // Wash Creatures #13-16 (Hamish, Thistle, Heather, Larkin) -> royal_crust resists brass_nozzle & yields to prism_sprayer
    expect(state.washCreature('meadow_skylark', 0.5, 'brass_nozzle', 201_000).resistedByGrimeType).toBe(
      'royal_crust',
    );
    expect(state.washCreature('highland_calf', 1.0, 'gale_bellows', 202_000).becameRescued).toBe(true);
    expect(state.washCreature('mountain_goat', 1.0, 'pressure_lance', 203_000).becameRescued).toBe(true);
    expect(state.washCreature('pine_marten', 1.0, 'gale_bellows', 204_000).becameRescued).toBe(true);
    expect(state.washCreature('meadow_skylark', 1.0, 'prism_sprayer', 205_000).becameRescued).toBe(true);

    // Unlock Mountain Cable-Car shortcut + Curios #10-12 + Peak Spruce-Ups
    state.snapSurfaceSpotless('peak:cable_car');
    expect(state.isShortcutUnlocked('peak_cablecar_shortcut')).toBe(true);
    state.snapSurfaceSpotless('peak:curio_cairn');
    state.snapSurfaceSpotless('peak:curio_windmill');
    state.snapSurfaceSpotless('peak:curio_summit');
    expect(state.getCurioTeacupsFound()).toContain('curio:peak_prism');
    expect(state.unlockFarmSpruceUp('spruce_tea_pavilion')).toBe(true);

    // Complete all 12 Shrines -> 12 Golden Kettle Charms -> Gran's Master Shine!
    for (const sid of [
      'shrine1:wheel_west', 'shrine1:wheel_center', 'shrine1:wheel_east', 'shrine1:sluice_arch',
      'shrine2:buoy_west', 'shrine2:buoy_east', 'shrine2:foam_chimes',
      'shrine3:kettle_low', 'shrine3:kettle_mid', 'shrine3:kettle_high',
      'shrine4:weight_west', 'shrine4:weight_east', 'shrine4:drawbridge_latch',
      'shrine5:chime_low', 'shrine5:chime_mid', 'shrine5:chime_high',
      'shrine6:tower_base', 'shrine6:tower_balcony', 'shrine6:brass_fogbell',
      'shrine7:shutter_west', 'shrine7:shutter_east', 'shrine7:prism_pedestal',
      'shrine8:mosaic_outer', 'shrine8:mosaic_middle', 'shrine8:mosaic_center',
      'shrine9:geyser_north', 'shrine9:geyser_south', 'shrine9:lantern_arch',
      'shrine10:vane_north', 'shrine10:vane_south', 'shrine10:wind_bell',
      'shrine11:arch_left', 'shrine11:arch_right', 'shrine11:prism_keystone',
      'shrine12:kettle_spout', 'shrine12:kettle_handle', 'shrine12:kettle_crown',
    ]) {
      state.snapSurfaceSpotless(sid);
    }
    expect(state.getResources().goldenKettleCharms).toBe(12);
    expect(state.getActiveCharmPerks().find((p) => p.id === 'grans_master_shine')?.unlocked).toBe(true);
    expect(
      events.some((e) => e.type === 'charm_perk_unlocked' && e.perkId === 'grans_master_shine'),
    ).toBe(true);

    // 3-Phase Climax on Sunday Roast 2.0 (zero stress, zero failure!)
    expect(state.getClimaxState().completedCount).toBe(0);
    state.snapSurfaceSpotless('peak:roast_mist_vents');
    expect(state.getClimaxState()).toMatchObject({
      started: true,
      phase1Clean: true,
      completedCount: 1,
      cleaned: false,
      readyForEnding: false,
    });
    state.snapSurfaceSpotless('peak:roast_royal_shell');
    state.snapSurfaceSpotless('peak:roast_gravy_core');
    expect(state.getClimaxState()).toMatchObject({
      phase1Clean: true,
      phase2Clean: true,
      phase3Clean: true,
      completedCount: 3,
      cleaned: true,
      readyForEnding: true,
      endingCompleted: false,
    });
    expect(state.hasStoryBeat('roast_climax_cleaned')).toBe(true);

    // Return to Farmhouse Kitchen & trigger Heartfelt Ending!
    state.setZone('kitchen', { x: 0, y: 0, z: 2 }, 0);
    const ending = state.completeEnding();
    expect(ending.ok).toBe(true);
    expect(ending.alreadyCompleted).toBe(false);
    expect(state.isEndingCompleted()).toBe(true);
    expect(state.getClimaxState().readyForEnding).toBe(false);
    expect(state.getTeaRitual().wrongCupServed).toBe(false);
    expect(state.hasTastedMeal('meal_honest_soup')).toBe(true);
    expect(state.hasStoryBeat('ending_honest_soup')).toBe(true);
    expect(state.hasStoryBeat('post_game_unlocked')).toBe(true);
    expect(state.hasBuff('proper_cuppa')).toBe(true);

    // Post-ending Tea Ritual is a warm "Cheers!" clink with Her Cup served right first try!
    const cheers = state.swapTeaCups();
    expect(cheers.ok).toBe(true);
    expect(STAGE3D_BANTER_POOLS.postGameTeaCheers.some((l) => l.id === cheers.line.id)).toBe(true);
    // Refreshing tea tray after 3 more surfaces keeps wrongCupServed === false forever!
    state.snapSurfaceSpotless('kitchen:sink');
    state.snapSurfaceSpotless('kitchen:stove');
    state.snapSurfaceSpotless('kitchen:tea_table');
    expect(state.getTeaRitual().trayReady).toBe(true);
    expect(state.getTeaRitual().wrongCupServed).toBe(false);

    // Ending story pages pull directly from PERSONAL_DETAILS and Stage 3D banter stays concise
    expect(ENDING_STORY_PAGES).toHaveLength(4);
    expect(
      ENDING_STORY_PAGES.some(
        (p) =>
          p.body.includes(PERSONAL_DETAILS.herCup.name) &&
          p.body.includes(PERSONAL_DETAILS.hisCup.name),
      ),
    ).toBe(true);
    for (const line of Object.values(STAGE3D_BANTER_POOLS).flat()) {
      expect(line.text.length).toBeLessThanOrEqual(118);
    }

    // Save/load preserves endingCompleted & post-ending state cleanly
    const saved = state.toSaveData('2026-12-31T09:00:00Z');
    const reloaded = new GameState(saved);
    expect(reloaded.isEndingCompleted()).toBe(true);
    expect(reloaded.getTeaRitual().wrongCupServed).toBe(false);
    expect(reloaded.hasTastedMeal('meal_honest_soup')).toBe(true);
    expect(reloaded.getResources().goldenKettleCharms).toBe(12);
    expect(reloaded.getAlmanacSummary().mealsTastedCount).toBe(1); // counts Terrible Meals (meal_leek), not 2
  });
});
