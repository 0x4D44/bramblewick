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
});
