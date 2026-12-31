import { describe, expect, it } from 'vitest';
import {
  CHARM_PERKS_CATALOG,
  CREATURES_CATALOG,
  CROPS_CATALOG,
  CURIO_TEACUPS_CATALOG,
  FARM_SPRUCE_UPS_CATALOG,
  GADGETS_CATALOG,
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
  STAGE3C_ALL_SURFACES,
  STAGE3C_BANTER_POOLS,
} from '../data/greenhouse';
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
    expect(state.getRegionProgress().totalCount).toBe(STAGE3C_ALL_SURFACES.length);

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

    // Verify Stage 3C expanded catalogs (Regions 1-3)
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
    ]);
    expect(GADGETS_CATALOG.map((g) => g.gadgetId)).toEqual([
      'brass_nozzle',
      'suds_cannon',
      'pressure_lance',
      'kettle_hopper',
      'steam_wand',
      'whisk_spinner',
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
    ]);
    expect(CREATURES_CATALOG).toHaveLength(12);
    expect(SHRINES_CATALOG).toHaveLength(9);
    expect(CURIO_TEACUPS_CATALOG).toHaveLength(9);
    expect(STICKY_NOTES_CATALOG).toHaveLength(9);
    expect(CHARM_PERKS_CATALOG).toHaveLength(4);
    expect(FARM_SPRUCE_UPS_CATALOG).toHaveLength(6);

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
});
