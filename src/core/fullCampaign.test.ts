import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CREATURES_CATALOG,
  CROPS_CATALOG,
  FARM_SPRUCE_UPS_CATALOG,
  GADGETS_CATALOG,
  MEALS_CATALOG,
  SHRINES_CATALOG,
  STICKY_NOTES_CATALOG,
} from '../data/catalog';
import { STAGE2_BANTER_POOLS } from '../data/farmstead';
import { STAGE3C_BANTER_POOLS } from '../data/greenhouse';
import { STAGE3B_BANTER_POOLS } from '../data/harbour';
import { KITCHEN_BANTER_POOLS } from '../data/kitchen';
import { STAGE3A_BANTER_POOLS } from '../data/orchard';
import {
  ALL_ISLAND_SURFACES,
  CLIMAX_SURFACE_IDS,
  ENDING_STORY_PAGES,
  STAGE3D_BANTER_POOLS,
} from '../data/peak';
import { PERSONAL_DETAILS } from '../data/personal';
import { AMBIENT_WASH_QUIET_MS, GameState, type AnyBanterPoolKey } from './gameState';
import { createFreshSaveData } from './migrations';
import { DEFAULT_PLAYER_SETTINGS, type CropId, type GameEvent, type GadgetId } from './types';

function pickEffectiveUnlockedGadget(state: GameState, grimeType: string): GadgetId | null {
  const priority: GadgetId[] =
    grimeType === 'roast_grime'
      ? ['brass_nozzle', 'prism_sprayer']
      : grimeType === 'sticky_glaze'
        ? ['suds_cannon', 'prism_sprayer', 'gale_bellows', 'steam_wand', 'whisk_spinner', 'kettle_hopper']
        : grimeType === 'baked_crust'
          ? ['pressure_lance', 'prism_sprayer']
          : grimeType === 'taffy_vine'
            ? ['steam_wand', 'prism_sprayer']
            : ['prism_sprayer'];

  for (const gid of priority) {
    if (state.getGadgetProgress(gid).unlocked) return gid;
  }
  return null;
}

function cleanZoneSurfacesIfEffective(state: GameState, zoneId: string, nowMs: number): number {
  let cleaned = 0;
  for (const def of ALL_ISLAND_SURFACES) {
    if (def.zoneId !== zoneId) continue;
    if (state.isSurfaceSpotless(def.surfaceId)) continue;
    const gid = pickEffectiveUnlockedGadget(state, def.grimeType);
    if (!gid) continue;

    // Prove the chosen unlocked gadget is genuinely effective via stampSurface before snapping!
    const probe = state.stampSurface(
      {
        surfaceId: def.surfaceId,
        u: 0.5,
        v: 0.5,
        radiusUv: 0.25,
        strength: 0.8,
        gadgetId: gid,
      },
      DEFAULT_PLAYER_SETTINGS,
      nowMs,
    );
    expect(probe.resistedByGrimeType).toBeUndefined();
    expect(probe.pixelsChanged).toBeGreaterThan(0);
    if (!state.isSurfaceSpotless(def.surfaceId)) {
      state.snapSurfaceSpotless(def.surfaceId);
    }
    cleaned++;
  }
  return cleaned;
}

function growAndHarvestCrop(state: GameState, cropId: CropId, targetStock: number, clock: { ms: number }): void {
  const unlockedBeds = state.getFarmBeds().filter((b) => b.unlocked && b.cropId === null);
  expect(unlockedBeds.length).toBeGreaterThan(0);
  expect(state.getUnlockedSeeds()).toContain(cropId);

  let guard = 0;
  while (state.getCropCount(cropId) < targetStock && guard < 10) {
    guard++;
    const plantedBeds: string[] = [];
    for (const bed of unlockedBeds) {
      if (state.plantCrop(bed.bedId, cropId)) {
        state.waterFarmBed(bed.bedId);
        plantedBeds.push(bed.bedId);
      }
    }
    expect(plantedBeds.length).toBeGreaterThan(0);
    state.tick(120, clock.ms + 120_000);
    clock.ms += 120_000;
    for (const bedId of plantedBeds) {
      const res = state.harvestCrop(bedId);
      expect(res.ok).toBe(true);
    }
  }
  expect(state.getCropCount(cropId)).toBeGreaterThanOrEqual(targetStock);
}

describe('Stage 4 Polish: Personal Touches single-source audit & Full-Campaign Economy Simulation', () => {
  it('enforces src/data/personal.ts as the sole source of truth across src/data/ and src/core/', () => {
    const { herCup, hisCup, infamousDisaster, aiCatchphrase } = PERSONAL_DETAILS;

    // 1. Verify runtime data pools and ending pages consume PERSONAL_DETAILS directly
    const kitchenTexts = Object.values(KITCHEN_BANTER_POOLS)
      .flat()
      .map((l) => l.text);
    expect(kitchenTexts.some((t) => t.includes(herCup.name))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes(hisCup.shortLabel))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes(infamousDisaster.name))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes(infamousDisaster.shortLabel))).toBe(true);
    expect(kitchenTexts.some((t) => t.includes(aiCatchphrase.primaryLine))).toBe(true);

    const greenhouseTexts = Object.values(STAGE3C_BANTER_POOLS)
      .flat()
      .map((l) => l.text);
    expect(greenhouseTexts.some((t) => t.includes(infamousDisaster.name))).toBe(true);
    expect(greenhouseTexts.some((t) => t.includes(aiCatchphrase.primaryLine))).toBe(true);

    const peakNote = STICKY_NOTES_CATALOG.find((n) => n.noteId === 'note:peak_soup');
    expect(peakNote?.text).toContain(herCup.name);

    const endingCombined = ENDING_STORY_PAGES.map((p) => `${p.heading} ${p.body} ${p.subnote}`).join(' ');
    expect(endingCombined).toContain(herCup.name);
    expect(endingCombined).toContain(hisCup.name);

    const postGameTexts = STAGE3D_BANTER_POOLS.postGameTeaCheers.map((l) => l.text).join(' ');
    expect(postGameTexts).toContain(herCup.name);
    expect(postGameTexts).toContain(hisCup.shortLabel);

    // 2. Verify zero hardcoded personal default copies exist in non-test src/data/ or src/core/ source files
    const forbiddenLiterals = [
      'Mint-Green Bee Mug',
      'Tall Striped Tin Tankard',
      'Great Meringue Cloud Incident',
      'Put the kettle on, love.',
      'HER bee mug',
    ];
    const dirsToScan = [
      path.resolve(process.cwd(), 'src/data'),
      path.resolve(process.cwd(), 'src/core'),
    ];
    for (const dir of dirsToScan) {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.ts') || file.endsWith('.test.ts') || file === 'personal.ts') continue;
        const src = fs.readFileSync(path.join(dir, file), 'utf8');
        // Strip block & line comments so JSDoc examples don't false-positive while catching all code strings
        const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        for (const literal of forbiddenLiterals) {
          expect(codeOnly, `Found hardcoded "${literal}" in ${file}`).not.toContain(literal);
        }
      }
    }
  });

  it('cycles EVERY banter pool across all 6 data modules without repeats and keeps copy concise', () => {
    const state = new GameState();
    const allPools: Record<string, readonly { id: string; text: string }[]> = {
      ...KITCHEN_BANTER_POOLS,
      ...STAGE2_BANTER_POOLS,
      ...STAGE3A_BANTER_POOLS,
      ...STAGE3B_BANTER_POOLS,
      ...STAGE3C_BANTER_POOLS,
      ...STAGE3D_BANTER_POOLS,
    };

    for (const [poolKey, lines] of Object.entries(allPools)) {
      expect(lines.length, `Pool ${poolKey} must not be empty`).toBeGreaterThan(0);
      const seen = new Set<string>();
      for (let i = 0; i < lines.length; i++) {
        const line = state.nextFromPool(poolKey as AnyBanterPoolKey);
        expect(seen.has(line.id), `Pool ${poolKey} repeated ${line.id}`).toBe(false);
        seen.add(line.id);
        expect(line.text.trim().length).toBeGreaterThan(4);
        expect(line.text.length, `Line ${line.id} too long`).toBeLessThanOrEqual(120);
      }
    }
  });

  it('completes a full New Game -> 100% campaign with zero economy deadlocks across all 101 surfaces, 8 Mk III gadgets, 8 spruce-ups, 12 shrines, 12 meals & 16 creatures', () => {
    const state = new GameState(createFreshSaveData(), ALL_ISLAND_SURFACES, 10_000);
    const clock = { ms: 10_000 };
    const events: GameEvent[] = [];
    state.subscribe((ev) => events.push(ev));

    // Verify clean fresh start
    expect(state.getResources()).toEqual({ sparkleDew: 0, brassCogs: 0, goldenKettleCharms: 0 });
    expect(state.getCurrentZone()).toBe('kitchen');

    // --- ACT 0: Kitchen (verify zero dialogue interruptions while spraying!) ---
    state.pickUpWasher();
    state.swapTeaCups();
    state.setSprayingState(true, clock.ms);
    const eventsBeforeSpray = events.length;
    cleanZoneSurfacesIfEffective(state, 'kitchen', clock.ms);
    const dialogueDuringSpray = events
      .slice(eventsBeforeSpray)
      .filter((e) => e.type === 'dialogue_pill');
    expect(dialogueDuringSpray).toHaveLength(0);
    state.setSprayingState(false, clock.ms + 500);
    clock.ms += 500 + AMBIENT_WASH_QUIET_MS + 100;
    state.tick(3.0, clock.ms);
    expect(state.getZoneProgress('kitchen').allSpotless).toBe(true);

    // --- ACT 1A: Farmstead Yard + Suds Cannon + Orchard Gate + Shrine 1 ---
    state.setZone('farmstead_yard', { x: 0, y: 0, z: -1.6 }, 0);
    expect(state.washCreature('wool_lamb', 1.0, 'brass_nozzle', clock.ms).becameRescued).toBe(true);
    cleanZoneSurfacesIfEffective(state, 'farmstead_yard', clock.ms);
    growAndHarvestCrop(state, 'fizzberry', 6, clock);
    growAndHarvestCrop(state, 'honey_turnip', 6, clock);

    expect(state.craftOrUpgradeGadget('suds_cannon')).toMatchObject({ ok: true, newTier: 1 });
    cleanZoneSurfacesIfEffective(state, 'farmstead_yard', clock.ms);
    expect(state.getZoneProgress('farmstead_yard').allSpotless).toBe(true);
    expect(state.isShortcutUnlocked('orchard_gate')).toBe(true);
    expect(state.isZoneFastTravelUnlocked('sunmallow_orchard')).toBe(true);

    state.setZone('shrine_turning_wheel', { x: 0, y: 0, z: 3 }, 0);
    cleanZoneSurfacesIfEffective(state, 'shrine_turning_wheel', clock.ms);
    expect(state.getShrineProgress('shrine_turning_wheel')?.completed).toBe(true);

    // --- ACT 1B: Sunmallow Orchard + Shrines 2-3 ---
    state.setZone('sunmallow_orchard', { x: 0, y: 0, z: 4 }, 0);
    cleanZoneSurfacesIfEffective(state, 'sunmallow_orchard', clock.ms);
    expect(state.getZoneProgress('sunmallow_orchard').allSpotless).toBe(true);
    expect(state.hasStoryBeat('orchard_restored')).toBe(true);
    expect(state.isZoneFastTravelUnlocked('pebblecove_harbour')).toBe(true);

    for (const cid of ['speckled_hen', 'hedge_piglet', 'orchard_bunny'] as const) {
      const def = CREATURES_CATALOG.find((c) => c.creatureId === cid)!;
      const gid = pickEffectiveUnlockedGadget(state, def.grimeType)!;
      expect(state.washCreature(cid, 1.0, gid, clock.ms).becameRescued).toBe(true);
    }
    for (const zone of ['shrine_foam_bridge', 'shrine_three_kettles'] as const) {
      state.setZone(zone, { x: 0, y: 0, z: 3 }, 0);
      cleanZoneSurfacesIfEffective(state, zone, clock.ms);
    }
    expect(state.getResources().goldenKettleCharms).toBe(3);

    // --- ACT 2A: Pebblecove Harbour + Pressure Lance + Kettle Hopper + Shrines 4-6 ---
    state.setZone('pebblecove_harbour', { x: 0, y: 0, z: 4 }, 0);
    cleanZoneSurfacesIfEffective(state, 'pebblecove_harbour', clock.ms);
    growAndHarvestCrop(state, 'snap_pea', 6, clock);
    growAndHarvestCrop(state, 'puff_kelp', 6, clock);

    expect(state.craftOrUpgradeGadget('pressure_lance')).toMatchObject({ ok: true, newTier: 1 });
    expect(state.craftOrUpgradeGadget('kettle_hopper')).toMatchObject({ ok: true, newTier: 1 });
    cleanZoneSurfacesIfEffective(state, 'pebblecove_harbour', clock.ms);
    expect(state.getZoneProgress('pebblecove_harbour').allSpotless).toBe(true);
    expect(state.hasStoryBeat('harbour_restored')).toBe(true);
    expect(state.isZoneFastTravelUnlocked('mossglass_greenhouse')).toBe(true);

    for (const cid of ['harbour_seal', 'puffin_chick', 'teacup_crab', 'coastal_otter'] as const) {
      const def = CREATURES_CATALOG.find((c) => c.creatureId === cid)!;
      const gid = pickEffectiveUnlockedGadget(state, def.grimeType)!;
      expect(state.washCreature(cid, 1.0, gid, clock.ms).becameRescued).toBe(true);
    }
    for (const zone of [
      'shrine_cracked_shell',
      'shrine_harbour_rooftops',
      'shrine_singing_bell',
    ] as const) {
      state.setZone(zone, { x: 0, y: 0, z: 3 }, 0);
      cleanZoneSurfacesIfEffective(state, zone, clock.ms);
    }
    expect(state.getResources().goldenKettleCharms).toBe(6);

    // --- ACT 2B: Mossglass Greenhouse + Steam Wand + Whisk Spinner + Shrines 7-9 ---
    state.setZone('mossglass_greenhouse', { x: 0, y: 0, z: 4 }, 0);
    cleanZoneSurfacesIfEffective(state, 'mossglass_greenhouse', clock.ms);
    growAndHarvestCrop(state, 'sun_ginger', 6, clock);
    growAndHarvestCrop(state, 'glow_chamomile', 6, clock);

    expect(state.craftOrUpgradeGadget('steam_wand')).toMatchObject({ ok: true, newTier: 1 });
    expect(state.craftOrUpgradeGadget('whisk_spinner')).toMatchObject({ ok: true, newTier: 1 });
    cleanZoneSurfacesIfEffective(state, 'mossglass_greenhouse', clock.ms);
    expect(state.getZoneProgress('mossglass_greenhouse').allSpotless).toBe(true);
    expect(state.hasStoryBeat('greenhouse_restored')).toBe(true);
    expect(state.isZoneFastTravelUnlocked('teapot_peak')).toBe(true);

    for (const cid of ['barn_owlet', 'red_squirrel', 'moss_tortoise', 'woodland_fox'] as const) {
      const def = CREATURES_CATALOG.find((c) => c.creatureId === cid)!;
      const gid = pickEffectiveUnlockedGadget(state, def.grimeType)!;
      expect(state.washCreature(cid, 1.0, gid, clock.ms).becameRescued).toBe(true);
    }
    for (const zone of [
      'shrine_steamed_glass',
      'shrine_whirling_brush',
      'shrine_lantern_grove',
    ] as const) {
      state.setZone(zone, { x: 0, y: 0, z: 3 }, 0);
      cleanZoneSurfacesIfEffective(state, zone, clock.ms);
    }
    expect(state.getResources().goldenKettleCharms).toBe(9);

    // --- ACT 3: Teapot Peak + Gale Bellows + Prism Sprayer + Shrines 10-12 + 3-Phase Climax ---
    state.setZone('teapot_peak', { x: 0, y: 0, z: 1.25 }, Math.PI);
    cleanZoneSurfacesIfEffective(state, 'teapot_peak', clock.ms);
    expect(state.hasStoryBeat('peak_mist_cleared')).toBe(true);
    expect(state.isSurfaceSpotless(CLIMAX_SURFACE_IDS.phase1)).toBe(true);

    growAndHarvestCrop(state, 'cloud_oat', 6, clock);
    growAndHarvestCrop(state, 'star_rhubarb', 6, clock);
    expect(state.craftOrUpgradeGadget('gale_bellows')).toMatchObject({ ok: true, newTier: 1 });
    expect(state.craftOrUpgradeGadget('prism_sprayer')).toMatchObject({ ok: true, newTier: 1 });

    // Dissolve remaining Royal Crust on Teapot Peak & Sunday Roast 2.0 Phases 2-3!
    cleanZoneSurfacesIfEffective(state, 'teapot_peak', clock.ms);
    expect(state.getZoneProgress('teapot_peak').allSpotless).toBe(true);
    expect(state.getClimaxState()).toMatchObject({
      cleaned: true,
      readyForEnding: true,
      endingCompleted: false,
    });

    for (const cid of ['highland_calf', 'mountain_goat', 'pine_marten', 'meadow_skylark'] as const) {
      const def = CREATURES_CATALOG.find((c) => c.creatureId === cid)!;
      const gid = pickEffectiveUnlockedGadget(state, def.grimeType)!;
      expect(state.washCreature(cid, 1.0, gid, clock.ms).becameRescued).toBe(true);
    }
    for (const zone of ['shrine_four_winds', 'shrine_prism_arch', 'shrine_grand_kettle'] as const) {
      state.setZone(zone, { x: 0, y: 0, z: 3 }, 0);
      cleanZoneSurfacesIfEffective(state, zone, clock.ms);
    }
    expect(state.getResources().goldenKettleCharms).toBe(12);
    expect(state.getActiveCharmPerks().every((p) => p.unlocked)).toBe(true);

    // --- ENDING & SEAMLESS POST-GAME ---
    state.setZone('kitchen', { x: 0, y: 0, z: 2.2 }, 0);
    const ending = state.completeEnding();
    expect(ending.ok).toBe(true);
    expect(state.isEndingCompleted()).toBe(true);
    expect(state.getTeaRitual().wrongCupServed).toBe(false);
    expect(state.swapTeaCups().ok).toBe(true);

    // Read all 12 Sticky Notes & taste all 12 Terrible Meals!
    for (const note of STICKY_NOTES_CATALOG) {
      expect(state.readStickyNote(note.noteId)).not.toBeNull();
    }
    for (const crop of CROPS_CATALOG) {
      growAndHarvestCrop(state, crop.cropId, 12, clock);
    }
    for (const meal of MEALS_CATALOG) {
      expect(state.cookAndEatMeal(meal.mealId).ok, `Meal ${meal.mealId} failed`).toBe(true);
    }

    // --- FULL 100% ECONOMY AUDIT: Upgrade ALL 8 Gadgets to Mk III & buy ALL 8 Spruce-Ups! ---
    for (const gadget of GADGETS_CATALOG) {
      while (state.getGadgetProgress(gadget.gadgetId).tier < 3) {
        const res = state.craftOrUpgradeGadget(gadget.gadgetId);
        expect(
          res.ok,
          `Economy bottleneck upgrading ${gadget.gadgetId} (reason=${res.reason}, dew=${state.getResources().sparkleDew}, cogs=${state.getResources().brassCogs})`,
        ).toBe(true);
      }
    }
    for (const spruce of FARM_SPRUCE_UPS_CATALOG) {
      expect(
        state.unlockFarmSpruceUp(spruce.spruceId),
        `Economy bottleneck buying spruce-up ${spruce.spruceId} (dew=${state.getResources().sparkleDew})`,
      ).toBe(true);
    }

    // Verify 100% Island Completion Almanac!
    const almanac = state.getAlmanacSummary();
    expect(almanac.spotlessSurfaces).toBe(101);
    expect(almanac.totalSurfaces).toBe(101);
    expect(almanac.overallCleanRatio).toBe(1);
    expect(almanac.rescuedCreaturesCount).toBe(16);
    expect(almanac.completedShrinesCount).toBe(SHRINES_CATALOG.length);
    expect(almanac.curiosFoundCount).toBe(12);
    expect(almanac.mealsTastedCount).toBe(12);
    expect(almanac.stickyNotesReadCount).toBe(12);
    expect(almanac.goldenKettleCharms).toBe(12);
    expect(state.getUnlockedSpruceUps()).toHaveLength(8);
    expect(state.getResources().sparkleDew).toBeGreaterThanOrEqual(0);
    expect(state.getResources().brassCogs).toBeGreaterThanOrEqual(0);
  });
});
