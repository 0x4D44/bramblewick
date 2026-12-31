import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_SETTINGS, type PlayerSettings } from '../core/types';
import { PERSONAL_DETAILS } from '../data/personal';
import { BramblewickHud, type HudCallbacks } from './hud';

function createCallbacks(overrides: Partial<HudCallbacks> = {}): HudCallbacks {
  return {
    onSettingsChange: vi.fn(),
    onSprayHoldChange: vi.fn(),
    onSprayLockToggle: vi.fn(),
    onTeaSwapClick: vi.fn(),
    onPipPingClick: vi.fn(),
    onAiCatchphraseClick: vi.fn(),
    onPauseOpenChange: vi.fn(),
    onBackupExport: vi.fn(async () => ({ ok: true, message: 'Farm backup saved!' })),
    onBackupParseFile: vi.fn(async () => ({
      ok: true as const,
      token: { mock: true },
      summary: {
        exportedAt: '2026-12-31T02:00:00.000Z',
        regionId: 'farmstead' as const,
        cleanedSurfacesCount: 5,
        rescuedCreaturesCount: 0,
        completedShrinesCount: 0,
        mugSwapsCount: 2,
        endingCompleted: false,
      },
    })),
    onBackupConfirmRestore: vi.fn(async () => ({ ok: true, message: 'Farm restored!' })),
    onNewGameConfirm: vi.fn(async () => {}),
    onBackupReminderSnooze: vi.fn(),
    onUiTap: vi.fn(),
    ...overrides,
  };
}

describe('BramblewickHud', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
    vi.restoreAllMocks();
  });

  it('shows PREVIEW pill only in preview mode and hides it in release mode', () => {
    const prevHud = new BramblewickHud(host, createCallbacks(), { isPreview: true });
    expect(host.querySelector('[data-testid="preview-pill"]')).not.toBeNull();
    prevHud.dispose();

    const relHud = new BramblewickHud(host, createCallbacks(), { isPreview: false });
    expect(host.querySelector('[data-testid="preview-pill"]')).toBeNull();
    relHud.dispose();
  });

  it('updates live Kitchen cleanliness, Dew, Proper Cuppa buff, Target Surface, Tea Swap, and Pip Ping', () => {
    const cbs = createCallbacks();
    const hud = new BramblewickHud(host, cbs, { isPreview: true });

    hud.updateHudStats({
      kitchenCleanPct: 48,
      spotlessCount: 5,
      totalSurfaces: 12,
      sparkleDew: 145,
      properCuppaRemainingSec: 185,
    });
    expect(host.querySelector('[data-testid="hud-kitchen-clean"]')?.textContent).toContain('Kitchen 48%');
    expect(host.querySelector('[data-testid="hud-sparkle-dew"]')?.textContent).toContain('145 Dew');
    const cuppaEl = host.querySelector('[data-testid="hud-proper-cuppa"]') as HTMLElement;
    expect(cuppaEl.hidden).toBe(false);
    expect(cuppaEl.textContent).toContain('3:05');

    hud.updateTargetSurface({
      surfaceId: 'kitchen:stove',
      displayName: 'Cast-Iron Range & Stove',
      cleanRatio: 0.87,
      spotless: false,
    });
    const targetEl = host.querySelector('[data-testid="hud-target-surface"]') as HTMLElement;
    expect(targetEl.textContent).toContain('Cast-Iron Range & Stove');
    expect(targetEl.textContent).toContain('87%');

    hud.setTeaPrompt({ visible: true, wrongCupServed: true, totalSwaps: 0 });
    const teaBtn = host.querySelector('[data-testid="hud-tea-swap-btn"]') as HTMLButtonElement;
    expect(teaBtn.hidden).toBe(false);
    expect(teaBtn.textContent).toContain(PERSONAL_DETAILS.herCup.shortLabel);
    expect(teaBtn.textContent).toContain(PERSONAL_DETAILS.hisCup.shortLabel);
    teaBtn.click();
    expect(cbs.onTeaSwapClick).toHaveBeenCalledTimes(1);

    // Singular vs plural swap copy
    hud.setTeaPrompt({ visible: true, wrongCupServed: false, totalSwaps: 1 });
    expect(teaBtn.textContent).toContain('(1 swap)');
    expect(teaBtn.textContent).not.toContain('1 swaps');
    hud.setTeaPrompt({ visible: true, wrongCupServed: false, totalSwaps: 2 });
    expect(teaBtn.textContent).toContain('(2 swaps)');

    // Pause drawer hides ambient dialogue pills via data-pause-open attribute
    hud.setPauseOpen(true);
    expect(host.querySelector('.bw-ui-root')?.getAttribute('data-pause-open')).toBe('true');
    hud.setPauseOpen(false);
    expect(host.querySelector('.bw-ui-root')?.getAttribute('data-pause-open')).toBe('false');

    hud.setPipPingVisible(true);
    const pingBtn = host.querySelector('[data-testid="hud-pip-ping-btn"]') as HTMLButtonElement;
    expect(pingBtn.hidden).toBe(false);
    pingBtn.click();
    expect(cbs.onPipPingClick).toHaveBeenCalledTimes(1);

    hud.dispose();
  });

  it('wires every PlayerSettings control in the Pause/Settings drawer and reflects textScale + reducedMotion', () => {
    const received: PlayerSettings[] = [];
    const cbs = createCallbacks({
      onSettingsChange: (next) => received.push(next),
    });
    const hud = new BramblewickHud(host, cbs);
    hud.applySettings(DEFAULT_PLAYER_SETTINGS);
    hud.setPauseOpen(true);

    (host.querySelector('[data-testid="setting-text-scale-extra_large"]') as HTMLButtonElement).click();
    expect(received.at(-1)?.textScale).toBe('extra_large');
    expect(host.querySelector('.bw-ui-root')?.getAttribute('data-text-scale')).toBe('extra_large');

    (host.querySelector('[data-testid="setting-wash-assist"]') as HTMLButtonElement).click();
    expect(received.at(-1)?.washAssist).toBe(true);

    (host.querySelector('[data-testid="setting-invert-y"]') as HTMLButtonElement).click();
    expect(received.at(-1)?.invertCameraY).toBe(true);

    (host.querySelector('[data-testid="setting-auto-aim"]') as HTMLButtonElement).click();
    expect(received.at(-1)?.autoAimSpray).toBe(false);

    (host.querySelector('[data-testid="setting-reduced-motion"]') as HTMLButtonElement).click();
    expect(received.at(-1)?.reducedMotion).toBe(true);
    expect(host.querySelector('.bw-ui-root')?.getAttribute('data-reduced-motion')).toBe('true');

    (host.querySelector('[data-testid="setting-fps-cosy_60"]') as HTMLButtonElement).click();
    expect(received.at(-1)?.frameRatePreference).toBe('cosy_60');

    hud.dispose();
  });

  it('supports Backup, Restore preview confirmation, New Game confirmation, and calm recovery/storage/update banners', async () => {
    const cbs = createCallbacks();
    const hud = new BramblewickHud(host, cbs);
    hud.setPauseOpen(true);

    // Backup export
    (host.querySelector('[data-testid="btn-backup-farm"]') as HTMLButtonElement).click();
    await Promise.resolve();
    expect(cbs.onBackupExport).toHaveBeenCalledTimes(1);

    // New game two-step confirmation
    (host.querySelector('[data-testid="btn-new-game"]') as HTMLButtonElement).click();
    const ngCard = host.querySelector('[data-testid="new-game-confirm-card"]') as HTMLElement;
    expect(ngCard.hidden).toBe(false);
    (host.querySelector('[data-testid="btn-confirm-new-game"]') as HTMLButtonElement).click();
    await Promise.resolve();
    expect(cbs.onNewGameConfirm).toHaveBeenCalledTimes(1);

    // Calm save-recovery toast, storage full banner, backup reminder, update banner
    hud.showRecoveryToast('2026-12-31T01:30:00.000Z');
    expect(host.querySelector('[data-testid="toast-save-recovery"]')).not.toBeNull();

    hud.showStorageFullBanner();
    expect(host.querySelector('[data-testid="banner-storage-full"]')).not.toBeNull();

    hud.showBackupReminderToast(12);
    expect(host.querySelector('[data-testid="toast-backup-reminder"]')).not.toBeNull();

    hud.showUpdateAvailableBanner();
    expect(host.querySelector('[data-testid="banner-update-ready"]')).not.toBeNull();

    // Dialogue pill with playful AI catchphrase reply button
    hud.showDialoguePill('bram', 'It is 94% operational!', 4500, { showAiReply: true });
    const replyBtn = host.querySelector('[data-testid="hud-ai-reply-btn"]') as HTMLButtonElement;
    expect(replyBtn.hidden).toBe(false);
    expect(replyBtn.textContent).toContain(PERSONAL_DETAILS.aiCatchphrase.primaryLine);
    replyBtn.click();
    expect(cbs.onAiCatchphraseClick).toHaveBeenCalledTimes(1);

    hud.dispose();
  });

  it('unblocks all-slots-corrupt modal during backup file restore confirmation and restores cleanly', async () => {
    const cbs = createCallbacks();
    const hud = new BramblewickHud(host, cbs);
    hud.showAllSlotsCorruptModal();

    const corruptModal = host.querySelector('[data-testid="all-slots-corrupt-modal"]') as HTMLElement;
    const drawer = host.querySelector('[data-testid="hud-settings-drawer"]') as HTMLElement;
    const previewCard = host.querySelector('[data-testid="restore-preview-card"]') as HTMLElement;
    const fileInput = host.querySelector('[data-testid="input-restore-file"]') as HTMLInputElement;

    expect(corruptModal.hidden).toBe(false);

    // Pick a valid backup file while corrupt modal is open
    const mockFile = new File(['{}'], 'farm.bramblewick.json', { type: 'application/json' });
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [mockFile] });
    fileInput.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();

    // Recovery backdrop must be hidden so Settings drawer & Confirm button are 100% unobstructed!
    expect(corruptModal.hidden).toBe(true);
    expect(drawer.hidden).toBe(false);
    expect(previewCard.hidden).toBe(false);

    // Cancelling while still unrecovered re-shows the recovery modal
    (host.querySelector('[data-testid="btn-cancel-restore"]') as HTMLButtonElement).click();
    expect(corruptModal.hidden).toBe(false);
    expect(drawer.hidden).toBe(true);

    // Pick again and confirm restore -> completes cleanly and hides both modal and drawer
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [mockFile] });
    fileInput.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();
    expect(corruptModal.hidden).toBe(true);

    (host.querySelector('[data-testid="btn-confirm-restore"]') as HTMLButtonElement).click();
    await Promise.resolve();
    await Promise.resolve();

    expect(cbs.onBackupConfirmRestore).toHaveBeenCalledTimes(1);
    expect(corruptModal.hidden).toBe(true);
    expect(drawer.hidden).toBe(true);

    hud.dispose();
  });

  it('supports Stage 2 Gadget Tray, Smart-Swap pill, Plant Picker, Stacking Buffs, Workbench & Terrible Meals drawers', () => {
    const onEquipGadget = vi.fn();
    const onPlantSeedClick = vi.fn();
    const onCraftOrUpgradeGadget = vi.fn();
    const onUnlockSpruceUp = vi.fn();
    const onCookMeal = vi.fn();

    const cbs = createCallbacks({
      onEquipGadget,
      onPlantSeedClick,
      onCraftOrUpgradeGadget,
      onUnlockSpruceUp,
      onCookMeal,
    });
    const hud = new BramblewickHud(host, cbs);

    // Stacking Proper Cuppa + Terrible Meal buff + Cogs + Kettle Charms
    hud.updateHudStats({
      zoneLabel: 'Farmstead',
      kitchenCleanPct: 62,
      spotlessCount: 5,
      totalSurfaces: 8,
      sparkleDew: 140,
      brassCogs: 2,
      goldenKettleCharms: 1,
      properCuppaRemainingSec: 180,
      mealBuff: { label: 'Bubble Boots', remainingSec: 145 },
    });
    expect(host.querySelector('[data-testid="hud-kitchen-clean"]')?.textContent).toContain('Farmstead 62%');
    expect((host.querySelector('[data-testid="hud-brass-cogs"]') as HTMLElement).hidden).toBe(false);
    expect((host.querySelector('[data-testid="hud-kettle-charms"]') as HTMLElement).hidden).toBe(false);
    expect((host.querySelector('[data-testid="hud-proper-cuppa"]') as HTMLElement).hidden).toBe(false);
    expect((host.querySelector('[data-testid="hud-meal-buff"]') as HTMLElement).hidden).toBe(false);
    expect(host.querySelector('[data-testid="hud-meal-buff"]')?.textContent).toContain('Bubble Boots 2:25');

    // 1-tap Gadget Tray & Smart-Swap pill
    hud.setGadgetTray([
      { gadgetId: 'brass_nozzle', shortLabel: 'Nozzle', icon: '💧', tier: 1, equipped: true },
      { gadgetId: 'suds_cannon', shortLabel: 'Suds', icon: '🫧', tier: 1, equipped: false },
    ]);
    (host.querySelector('[data-testid="hud-gadget-suds_cannon"]') as HTMLButtonElement).click();
    expect(onEquipGadget).toHaveBeenCalledWith('suds_cannon');

    hud.showSmartSwapPrompt({
      visible: true,
      label: '🫧 Sticky Glaze! Try Suds Cannon?',
      targetGadgetId: 'suds_cannon',
    });
    const swapPill = host.querySelector('[data-testid="hud-smart-swap-btn"]') as HTMLButtonElement;
    expect(swapPill.hidden).toBe(false);
    swapPill.click();
    expect(onEquipGadget).toHaveBeenCalledTimes(2);
    expect(swapPill.hidden).toBe(true);

    // 1-tap Plant Picker
    hud.setPlantSeedPicker([
      { cropId: 'fizzberry', label: 'Fizzberry' },
      { cropId: 'honey_turnip', label: 'Honey-Turnip' },
    ]);
    (host.querySelector('[data-testid="hud-plant-fizzberry"]') as HTMLButtonElement).click();
    expect(onPlantSeedClick).toHaveBeenCalledWith('fizzberry');

    // Workbench Drawer
    hud.setWorkbenchOpen(true, {
      sparkleDew: 140,
      brassCogs: 2,
      cropSummary: '4 Fizzberries',
      gadgets: [
        {
          gadgetId: 'suds_cannon',
          name: 'Suds Cannon',
          bramOriginalName: 'Algorithmic Bubble Cloud',
          description: 'Dissolves Sticky Glaze cleanly.',
          unlocked: false,
          tier: 1,
          maxTier: 2,
          actionLabel: 'Fix Suds Cannon',
          costSummary: '3 Fizzberries · 1 Cog · 20 Dew',
          canAfford: true,
          maxed: false,
        },
      ],
      spruceUps: [
        {
          id: 'spruce_flowerboxes',
          name: 'Sunlit Flowerboxes',
          description: 'Cheery blooms on the porch.',
          dewCost: 35,
          unlocked: false,
          canAfford: true,
        },
      ],
    });
    expect(host.querySelector('.bw-ui-root')?.getAttribute('data-pause-open')).toBe('true');
    (host.querySelector('[data-testid="workbench-craft-suds_cannon"]') as HTMLButtonElement).click();
    expect(onCraftOrUpgradeGadget).toHaveBeenCalledWith('suds_cannon');
    (host.querySelector('[data-testid="workbench-spruce-btn-spruce_flowerboxes"]') as HTMLButtonElement).click();
    expect(onUnlockSpruceUp).toHaveBeenCalledWith('spruce_flowerboxes');

    // Terrible Meals Drawer
    hud.setMealsOpen(true, [
      {
        mealId: 'meal_fizzberry',
        cropId: 'fizzberry',
        cropName: 'Fizzberry',
        cropOwned: 4,
        grandName: 'Deep-Learning Fizzberry Aspic',
        visualLook: 'Wobbling cobalt jelly cube.',
        pipNote: 'It vibrates when you speak near it.',
        buffLabel: 'Bubble Boots (+20% speed)',
        tasted: false,
        active: false,
      },
    ]);
    (host.querySelector('[data-testid="meal-cook-meal_fizzberry"]') as HTMLButtonElement).click();
    expect(onCookMeal).toHaveBeenCalledWith('meal_fizzberry');

    hud.dispose();
  });

  it('opens Farm Almanac & Island Map drawer, renders curios/animals/zones, and fires fast-travel callback', () => {
    const onOpenAlmanacRequest = vi.fn();
    const onFastTravel = vi.fn();
    const hud = new BramblewickHud(host, createCallbacks({ onOpenAlmanacRequest, onFastTravel }));

    (host.querySelector('[data-testid="hud-almanac-btn"]') as HTMLButtonElement).click();
    expect(onOpenAlmanacRequest).toHaveBeenCalledTimes(1);

    hud.setAlmanacOpen(true, {
      overallCleanPct: 54,
      mugSwaps: 1,
      goldenKettleCharms: 3,
      charmPerkNote: 'Copper Polish active (+10% wash flow across all gadgets)!',
      tastedMealsCount: 2,
      totalMealsCount: 3,
      unlockedSeedsCount: 3,
      totalCropsCount: 3,
      completedShrinesCount: 3,
      totalShrinesCount: 3,
      zones: [
        {
          zoneId: 'kitchen',
          label: 'Farmhouse Kitchen',
          cleanPct: 80,
          spotlessCount: 9,
          totalCount: 12,
          unlocked: true,
          isCurrent: false,
          canFastTravel: true,
        },
        {
          zoneId: 'farmstead_yard',
          label: 'Bramblewick Farmyard',
          cleanPct: 60,
          spotlessCount: 5,
          totalCount: 8,
          unlocked: true,
          isCurrent: true,
          canFastTravel: true,
        },
      ],
      animals: [
        {
          creatureId: 'speckled_hen',
          name: 'Dot the Speckled Hen',
          home: 'Cottage Coop',
          rescued: true,
          timesPetted: 2,
        },
      ],
      curios: [
        {
          curioId: 'curio:orchard_waterfall',
          name: 'Apple-Blossom Demitasse',
          regionLabel: 'Sunmallow Orchard',
          found: true,
        },
      ],
    });

    expect(host.querySelector('[data-testid="almanac-summary"]')?.textContent).toContain('1 mug swap');
    expect(host.querySelector('[data-testid="almanac-animal-speckled_hen"]')?.textContent).toContain(
      'Dot the Speckled Hen',
    );
    expect(host.querySelector('[data-testid="almanac-curio-curio:orchard_waterfall"]')?.textContent).toContain(
      'Apple-Blossom Demitasse',
    );

    (host.querySelector('[data-testid="almanac-travel-kitchen"]') as HTMLButtonElement).click();
    expect(onFastTravel).toHaveBeenCalledWith('kitchen');
    expect(hud.isAlmanacOpen()).toBe(false);

    hud.showCurioTeacupToast('Apple-Blossom Demitasse', 1);
    expect(host.querySelector('[data-testid="toast-curio-found"]')).not.toBeNull();

    hud.dispose();
  });

  it('shows 1-thumb Kettle-Hopper button when unlocked and deduplicates/clears transient info toasts when a drawer opens (#82)', () => {
    const onHopClick = vi.fn();
    const hud = new BramblewickHud(host, createCallbacks({ onHopClick }));

    const hopBtn = host.querySelector('[data-testid="hud-hop-btn"]') as HTMLButtonElement;
    expect(hopBtn.hidden).toBe(true);
    hud.setHopButtonVisible(true);
    expect(hopBtn.hidden).toBe(false);
    hopBtn.click();
    expect(onHopClick).toHaveBeenCalledTimes(1);

    // Rapid duplicate info toasts deduplicate instead of stacking
    hud.showInfoToast('Farm restored!', 'sage', 4500);
    hud.showInfoToast('Farm restored!', 'sage', 4500);
    expect(host.querySelectorAll('.bw-toast').length).toBe(1);

    // Opening a drawer clears transient info toasts & non-critical reminders while preserving critical storage-full banner (#82, #156)
    hud.showStorageFullBanner();
    hud.showBackupReminderToast(7);
    hud.showUpdateAvailableBanner();
    expect(host.querySelector('[data-testid="toast-backup-reminder"]')).not.toBeNull();
    expect(host.querySelectorAll('.bw-toast').length).toBe(4);
    hud.setPauseOpen(true);
    expect(host.querySelector('[data-testid="toast-backup-reminder"]')).toBeNull();
    expect(host.querySelector('[data-testid="banner-update-ready"]')).toBeNull();
    expect(host.querySelectorAll('.bw-toast').length).toBe(1);
    expect(host.querySelector('[data-testid="banner-storage-full"]')).not.toBeNull();

    // Also clears backup reminder when opening Almanac drawer
    hud.setPauseOpen(false);
    hud.showBackupReminderToast(8);
    expect(host.querySelector('[data-testid="toast-backup-reminder"]')).not.toBeNull();
    hud.setAlmanacOpen(true);
    expect(host.querySelector('[data-testid="toast-backup-reminder"]')).toBeNull();
    expect(host.querySelector('[data-testid="banner-storage-full"]')).not.toBeNull();

    hud.showHarbourNotebookToast("Bram's Harbour Notebook", 'A quiet scribble about the teapot crest.');
    expect(host.querySelector('[data-testid="toast-harbour-notebook"]')).not.toBeNull();

    hud.showPipConfessionToast("Pip's Quiet Confession", 'I left the Sunday Roast dial on High so you would keep smiling.');
    expect(host.querySelector('[data-testid="toast-pip-confession"]')).not.toBeNull();

    // #94 multi-row responsive Gadget Tray switches to 2-row grid for 5–8 gadgets
    hud.setGadgetTray([
      { gadgetId: 'brass_nozzle', shortLabel: 'Nozzle', icon: '💧', tier: 3, equipped: true },
      { gadgetId: 'suds_cannon', shortLabel: 'Suds', icon: '🫧', tier: 3, equipped: false },
      { gadgetId: 'pressure_lance', shortLabel: 'Lance', icon: '🎯', tier: 2, equipped: false },
      { gadgetId: 'kettle_hopper', shortLabel: 'Hopper', icon: '☁', tier: 2, equipped: false },
      { gadgetId: 'steam_wand', shortLabel: 'Steam', icon: '♨', tier: 1, equipped: false },
      { gadgetId: 'whisk_spinner', shortLabel: 'Whisk', icon: '🌀', tier: 1, equipped: false },
    ]);
    const trayEl = host.querySelector('[data-testid="hud-gadget-tray"]') as HTMLElement;
    expect(trayEl.classList.contains('is-grid')).toBe(true);
    expect(trayEl.classList.contains('is-grid-4')).toBe(false);
    expect(trayEl.querySelectorAll('button').length).toBe(6);

    // 8-gadget tray upgrades cleanly to 2x4 grid
    hud.setGadgetTray([
      { gadgetId: 'brass_nozzle', shortLabel: 'Nozzle', icon: '💧', tier: 3, equipped: true },
      { gadgetId: 'suds_cannon', shortLabel: 'Suds', icon: '🫧', tier: 3, equipped: false },
      { gadgetId: 'pressure_lance', shortLabel: 'Lance', icon: '🎯', tier: 3, equipped: false },
      { gadgetId: 'kettle_hopper', shortLabel: 'Hopper', icon: '☁', tier: 3, equipped: false },
      { gadgetId: 'steam_wand', shortLabel: 'Steam', icon: '♨', tier: 3, equipped: false },
      { gadgetId: 'whisk_spinner', shortLabel: 'Whisk', icon: '🌀', tier: 3, equipped: false },
      { gadgetId: 'gale_bellows', shortLabel: 'Gale', icon: '🍃', tier: 2, equipped: false },
      { gadgetId: 'prism_sprayer', shortLabel: 'Prism', icon: '🌈', tier: 1, equipped: false },
    ]);
    expect(trayEl.classList.contains('is-grid-4')).toBe(true);
    expect(trayEl.querySelectorAll('button').length).toBe(8);

    hud.dispose();
  });

  it('opens Storybook Ending & Postcard Credits overlay, advances pages, and invokes Keep Playing callback', () => {
    const onEndingKeepPlaying = vi.fn();
    const hud = new BramblewickHud(host, createCallbacks({ onEndingKeepPlaying }));

    hud.openEndingOverlay({
      overallCleanPct: 92,
      spotlessSurfaces: 94,
      totalSurfaces: 102,
      rescuedAnimalsCount: 16,
      totalAnimalsCount: 16,
      goldenKettleCharms: 12,
      totalShrinesCount: 12,
      curiosFoundCount: 12,
      totalCuriosCount: 12,
      mealsTastedCount: 12,
      mugSwaps: 7,
    });

    const overlay = host.querySelector('[data-testid="ending-overlay"]') as HTMLElement;
    expect(overlay.hidden).toBe(false);
    expect(overlay.textContent).toContain('Honest Soup');
    expect(overlay.textContent).toContain(PERSONAL_DETAILS.herCup.name);
    expect(overlay.textContent).not.toContain('your Her Bee Mug');

    // Page 2 shows real postcard journey stats
    (host.querySelector('[data-testid="ending-next-btn"]') as HTMLButtonElement).click();
    const stats = host.querySelector('[data-testid="ending-postcard-stats"]') as HTMLElement;
    expect(stats.textContent).toContain('16/16 Rescued');
    expect(stats.textContent).toContain('12/12 Teacups');
    expect(stats.textContent).toContain('7 Mug Swaps');

    // Page 3 -> Keep Playing closes overlay seamlessly
    (host.querySelector('[data-testid="ending-next-btn"]') as HTMLButtonElement).click();
    (host.querySelector('[data-testid="ending-keep-playing-btn"]') as HTMLButtonElement).click();
    expect(overlay.hidden).toBe(true);
    expect(onEndingKeepPlaying).toHaveBeenCalledTimes(1);

    // Post-ending Tea Prompt celebrates Her Bee Mug first try using PERSONAL_DETAILS!
    hud.setTeaPrompt({ visible: true, wrongCupServed: false, totalSwaps: 7, endingCompleted: true });
    expect(host.querySelector('[data-testid="hud-tea-swap-btn"]')?.textContent).toContain(
      PERSONAL_DETAILS.herCup.shortLabel,
    );
    expect(host.querySelector('[data-testid="hud-tea-swap-btn"]')?.textContent).toContain(
      PERSONAL_DETAILS.herCup.name,
    );

    hud.dispose();
  });
});
