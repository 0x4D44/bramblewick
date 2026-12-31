import { describe, expect, it } from 'vitest';
import { KITCHEN_BANTER_POOLS, KITCHEN_SURFACES } from '../data/kitchen';
import { PERSONAL_DETAILS } from '../data/personal';
import { AMBIENT_WASH_QUIET_MS, GameState, SURFACES_PER_FRESH_TEA_TRAY } from './gameState';
import { DIRTY_PIXEL_THRESHOLD } from './maskCodec';
import { DEFAULT_PLAYER_SETTINGS, type GameEvent } from './types';

describe('GameState deterministic Stage 1 Kitchen washing engine', () => {
  it('washes surfaces via UV stamps, preserves half-washed masks across save/load, and snaps spotless at 96% / 90%', () => {
    const state = new GameState();
    expect(state.getRegionProgress().totalCount).toBe(KITCHEN_SURFACES.length);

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
});
