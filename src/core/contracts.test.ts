import { describe, expect, it } from 'vitest';
import { PERSONAL_DETAILS } from '../data/personal';
import {
  CURRENT_SAVE_SCHEMA_VERSION,
  DEFAULT_PLAYER_SETTINGS,
  SURFACE_MASK_DIMENSIONS,
  WASH_THRESHOLDS,
} from './types';

describe('Stage 0 core contracts & personal defaults', () => {
  it('defines four non-empty personal defaults with visually unmistakable cups', () => {
    const { herCup, hisCup, infamousDisaster, aiCatchphrase } = PERSONAL_DETAILS;

    expect(herCup.name.length).toBeGreaterThan(2);
    expect(hisCup.name.length).toBeGreaterThan(2);
    expect(infamousDisaster.name.length).toBeGreaterThan(2);
    expect(aiCatchphrase.primaryLine.length).toBeGreaterThan(2);
    expect(aiCatchphrase.variants.length).toBeGreaterThanOrEqual(2);

    // Unmistakable visual contrast between her cup and his cup
    expect(herCup.visual.silhouette).not.toBe(hisCup.visual.silhouette);
    expect(herCup.visual.handleStyle).not.toBe(hisCup.visual.handleStyle);
    expect(herCup.visual.motif).not.toBe(hisCup.visual.motif);
    expect(herCup.visual.primaryHex.toLowerCase()).not.toBe(hisCup.visual.primaryHex.toLowerCase());
    expect(Math.abs(hisCup.visual.heightM - herCup.visual.heightM)).toBeGreaterThanOrEqual(0.03);
    expect(Math.abs(hisCup.visual.radiusM - herCup.visual.radiusM)).toBeGreaterThanOrEqual(0.01);
  });

  it('keeps forgiving wash thresholds strictly ordered below 100%', () => {
    expect(WASH_THRESHOLDS.pipPingRatio).toBeLessThan(WASH_THRESHOLDS.assistSpotlessRatio);
    expect(WASH_THRESHOLDS.assistSpotlessRatio).toBeLessThan(WASH_THRESHOLDS.normalSpotlessRatio);
    expect(WASH_THRESHOLDS.normalSpotlessRatio).toBeLessThan(1);
  });

  it('defines valid mask tiers, save schema version, and separate settings defaults', () => {
    expect(SURFACE_MASK_DIMENSIONS).toEqual({ small: 32, medium: 64, hero: 128 });
    expect(CURRENT_SAVE_SCHEMA_VERSION).toBe(3);
    expect(DEFAULT_PLAYER_SETTINGS.version).toBe(1);
    expect(DEFAULT_PLAYER_SETTINGS.cameraSensitivity).toBeGreaterThan(0);
    expect(DEFAULT_PLAYER_SETTINGS.masterVolume).toBeGreaterThan(0);
  });
});
