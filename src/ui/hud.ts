import {
  DEFAULT_PLAYER_SETTINGS,
  type ActiveInputMode,
  type BackupSummary,
  type CropId,
  type FrameRatePreference,
  type GadgetId,
  type GadgetTier,
  type MealId,
  type PlayerSettings,
  type TextScaleOption,
  type ZoneId,
} from '../core/types';
import { PERSONAL_DETAILS } from '../data/personal';
import { APP_CHANNEL, IS_PREVIEW } from '../env';
import type { VirtualStickVisualState } from '../input/inputManager';
import { AlmanacDrawer, type AlmanacViewModel } from './almanacDrawer';
import { renderHerCupSvg, renderHisCupSvg, renderSpeakerPortraitSvg } from './cupIcons';
import { EndingOverlay, type EndingViewModel } from './endingOverlay';
import { MealsDrawer, type TerribleMealCardModel } from './mealsDrawer';
import { WorkbenchDrawer, type WorkbenchViewModel } from './workbenchDrawer';
import './styles.css';

export interface HudStatsSnapshot {
  readonly zoneLabel?: string;
  readonly kitchenCleanPct: number;
  readonly spotlessCount: number;
  readonly totalSurfaces: number;
  readonly sparkleDew: number;
  readonly brassCogs?: number;
  readonly goldenKettleCharms?: number;
  readonly properCuppaRemainingSec: number | null;
  readonly mealBuff?: { readonly label: string; readonly remainingSec: number } | null;
}

export interface GadgetTrayItem {
  readonly gadgetId: GadgetId;
  readonly shortLabel: string;
  readonly icon: string;
  readonly tier: GadgetTier;
  readonly equipped: boolean;
}

export interface ContextActionSnapshot {
  readonly visible: boolean;
  readonly label: string;
  readonly testIdSuffix?: string;
}

export interface PlantSeedOption {
  readonly cropId: CropId;
  readonly label: string;
}

export interface SmartSwapPromptSnapshot {
  readonly visible: boolean;
  readonly label: string;
  readonly targetGadgetId: GadgetId | null;
}

export interface TargetSurfaceSnapshot {
  readonly surfaceId: string;
  readonly displayName: string;
  readonly cleanRatio: number;
  readonly spotless: boolean;
}

export interface TeaPromptSnapshot {
  readonly visible: boolean;
  readonly wrongCupServed: boolean;
  readonly totalSwaps: number;
  readonly endingCompleted?: boolean;
}

export type BackupParseOutcome =
  | { readonly ok: true; readonly summary: BackupSummary; readonly token: unknown }
  | { readonly ok: false; readonly message: string };

export interface HudCallbacks {
  readonly onSettingsChange: (next: PlayerSettings) => void;
  readonly onSprayHoldChange: (held: boolean) => void;
  readonly onSprayLockToggle: () => void;
  readonly onTeaSwapClick: () => void;
  readonly onPipPingClick: () => void;
  readonly onAiCatchphraseClick: () => void;
  readonly onPauseOpenChange: (open: boolean) => void;
  readonly onBackupExport: () => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onBackupParseFile: (file: File) => Promise<BackupParseOutcome>;
  readonly onBackupConfirmRestore: (token: unknown) => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onNewGameConfirm: () => Promise<void>;
  readonly onBackupReminderSnooze: () => void;
  readonly onUiTap?: () => void;
  // Stage 2 callbacks (optional so Stage 1 unit tests stay cleanly compatible!)
  readonly onEquipGadget?: (gadgetId: GadgetId) => void;
  readonly onContextActionClick?: () => void;
  readonly onPlantSeedClick?: (cropId: CropId) => void;
  readonly onCraftOrUpgradeGadget?: (gadgetId: GadgetId) => void;
  readonly onUnlockSpruceUp?: (spruceUpId: string) => void;
  readonly onCookMeal?: (mealId: MealId) => void;
  // Stage 3A Almanac / Island Map fast-travel callbacks
  readonly onOpenAlmanacRequest?: () => void;
  readonly onFastTravel?: (zoneId: ZoneId) => void;
  // Stage 3B Kettle-Jet Hopper 1-thumb cosy hop button callback
  readonly onHopClick?: () => void;
  // Stage 3D Ending storybook Keep Playing callback
  readonly onEndingKeepPlaying?: () => void;
}

function formatShortTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatBackupDate(iso: string | undefined): string {
  if (!iso) return 'a recent moment';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'a recent moment';
  try {
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

/**
 * Warm storybook handmade-toy HUD, first-load progress screen, non-blocking
 * dialogue pills, ergonomic touch buttons, and Pause/Settings/Backup/Restore drawer.
 *
 * Strictly leaves top-left [0, 0, 136x56] completely empty for /almanac-back.js.
 */
export class BramblewickHud {
  private readonly root: HTMLDivElement;
  private readonly callbacks: HudCallbacks;
  private settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS;
  private pauseOpen = false;
  private disposed = false;

  // Loader elements
  private readonly loaderEl: HTMLDivElement;
  private readonly loaderStatusEl: HTMLParagraphElement;
  private readonly loaderFillEl: HTMLDivElement;

  // Top bar elements
  private readonly topBarEl: HTMLElement;
  private readonly kitchenPctTextEl: HTMLSpanElement;
  private readonly kitchenBarFillEl: HTMLDivElement;
  private readonly dewValueEl: HTMLSpanElement;
  private readonly cogPillEl: HTMLDivElement;
  private readonly cogValueEl: HTMLSpanElement;
  private readonly charmPillEl: HTMLDivElement;
  private readonly charmValueEl: HTMLSpanElement;
  private readonly cuppaPillEl: HTMLDivElement;
  private readonly cuppaTimeEl: HTMLSpanElement;
  private readonly mealPillEl: HTMLDivElement;
  private readonly mealTimeEl: HTMLSpanElement;
  private readonly saveChipEl: HTMLSpanElement;
  private readonly menuBtnEl: HTMLButtonElement;

  // Target surface pill
  private readonly targetWrapEl: HTMLDivElement;
  private readonly targetCardEl: HTMLDivElement;
  private readonly targetNameEl: HTMLSpanElement;
  private readonly targetPctEl: HTMLSpanElement;
  private readonly targetFillEl: HTMLDivElement;

  // Dialogue pill + optional playful AI reply
  private readonly dialoguePillEl: HTMLDivElement;
  private readonly dialogueAvatarEl: HTMLDivElement;
  private readonly dialogueSpeakerEl: HTMLSpanElement;
  private readonly dialogueTextEl: HTMLSpanElement;
  private readonly aiReplyBtnEl: HTMLButtonElement;
  private dialogueHideTimer: number | null = null;
  private saveChipTimer: number | null = null;

  // Banner / Toast stack
  private readonly bannerStackEl: HTMLDivElement;
  private storageFullToastEl: HTMLDivElement | null = null;
  private backupReminderToastEl: HTMLDivElement | null = null;
  private updateBannerToastEl: HTMLDivElement | null = null;
  private endingReadyBannerEl: HTMLDivElement | null = null;
  private readonly transientToasts = new Set<HTMLDivElement>();
  private readonly transientToastTimers = new Map<HTMLDivElement, number>();

  // Floating stick & aim reticle
  private readonly stickRingEl: HTMLDivElement;
  private readonly stickKnobEl: HTMLDivElement;
  private readonly aimReticleEl: HTMLDivElement;

  // Ergonomic right-side action cluster
  private readonly smartSwapBtnEl: HTMLButtonElement;
  private smartSwapTargetGadget: GadgetId | null = null;
  private smartSwapHideTimer: number | null = null;
  private readonly contextActionBtnEl: HTMLButtonElement;
  private readonly plantPickerEl: HTMLDivElement;
  private readonly teaBtnEl: HTMLButtonElement;
  private readonly teaTitleEl: HTMLSpanElement;
  private readonly teaSubEl: HTMLSpanElement;
  private readonly pingBtnEl: HTMLButtonElement;
  private readonly gadgetTrayEl: HTMLDivElement;
  private readonly hopBtnEl: HTMLButtonElement;
  private readonly sprayLockBtnEl: HTMLButtonElement;
  private readonly sprayBtnEl: HTMLButtonElement;
  private sprayPointerId: number | null = null;

  // Stage 2, 3A & 3D Drawers / Overlays
  private readonly workbenchDrawer: WorkbenchDrawer;
  private readonly mealsDrawer: MealsDrawer;
  private readonly almanacDrawer: AlmanacDrawer;
  private readonly endingOverlay: EndingOverlay;

  // Pause / Settings / Backup drawer
  private readonly modalBackdropEl: HTMLDivElement;
  private readonly textScaleBtns: Map<TextScaleOption, HTMLButtonElement> = new Map();
  private readonly fpsBtns: Map<FrameRatePreference, HTMLButtonElement> = new Map();
  private readonly sensSliderEl: HTMLInputElement;
  private readonly sensValueEl: HTMLSpanElement;
  private readonly invertYBtnEl: HTMLButtonElement;
  private readonly washAssistBtnEl: HTMLButtonElement;
  private readonly autoAimBtnEl: HTMLButtonElement;
  private readonly reducedMotionBtnEl: HTMLButtonElement;
  private readonly masterVolEl: HTMLInputElement;
  private readonly musicVolEl: HTMLInputElement;
  private readonly sfxVolEl: HTMLInputElement;
  private readonly backupFileInputEl: HTMLInputElement;
  private readonly restorePreviewCardEl: HTMLDivElement;
  private readonly restorePreviewTextEl: HTMLParagraphElement;
  private readonly newGameConfirmCardEl: HTMLDivElement;
  private pendingRestoreToken: unknown = null;

  // All-slots-corrupt calm recovery modal
  private readonly recoveryBackdropEl: HTMLDivElement;
  private recoveryRequired = false;

  constructor(container: HTMLElement, callbacks: HudCallbacks, options?: { readonly isPreview?: boolean }) {
    this.callbacks = callbacks;
    const isPreview = options?.isPreview ?? IS_PREVIEW;

    this.root = document.createElement('div');
    this.root.className = 'bw-ui-root';
    this.root.dataset.textScale = this.settings.textScale;
    this.root.dataset.reducedMotion = String(this.settings.reducedMotion);
    this.root.dataset.inputMode = 'touch';
    this.root.dataset.channel = APP_CHANNEL;
    container.appendChild(this.root);

    // -----------------------------------------------------------------------
    // 1. Friendly First-Load Progress Screen
    // -----------------------------------------------------------------------
    this.loaderEl = document.createElement('div');
    this.loaderEl.className = 'bw-loader';
    this.loaderEl.setAttribute('role', 'status');
    this.loaderEl.setAttribute('aria-live', 'polite');

    const loaderCard = document.createElement('div');
    loaderCard.className = 'bw-loader-card';

    const loaderCups = document.createElement('div');
    loaderCups.className = 'bw-loader-cups';
    loaderCups.innerHTML = `${renderHerCupSvg(48)}${renderHisCupSvg(52)}`;
    loaderCard.appendChild(loaderCups);

    const loaderTitle = document.createElement('h1');
    loaderTitle.className = 'bw-loader-title';
    loaderTitle.textContent = 'Bramblewick';
    loaderCard.appendChild(loaderTitle);

    this.loaderStatusEl = document.createElement('p');
    this.loaderStatusEl.className = 'bw-loader-status';
    this.loaderStatusEl.textContent = 'Warming up the kettle…';
    loaderCard.appendChild(this.loaderStatusEl);

    const loaderTrack = document.createElement('div');
    loaderTrack.className = 'bw-loader-track';
    this.loaderFillEl = document.createElement('div');
    this.loaderFillEl.className = 'bw-loader-fill';
    loaderTrack.appendChild(this.loaderFillEl);
    loaderCard.appendChild(loaderTrack);

    this.loaderEl.appendChild(loaderCard);
    this.root.appendChild(this.loaderEl);

    // -----------------------------------------------------------------------
    // 2. Top HUD Bar (Strictly clear of top-left [0, 0, 120x52] Almanac zone)
    // -----------------------------------------------------------------------
    const topBar = document.createElement('header');
    topBar.className = 'bw-top-bar';
    this.topBarEl = topBar;

    const topStats = document.createElement('div');
    topStats.className = 'bw-top-stats';

    // Kitchen overall cleanliness badge
    const kitchenPill = document.createElement('div');
    kitchenPill.className = 'bw-pill bw-kitchen-pill';
    kitchenPill.dataset.testid = 'hud-kitchen-clean';
    this.kitchenPctTextEl = document.createElement('span');
    this.kitchenPctTextEl.textContent = 'Kitchen 0%';
    const miniBar = document.createElement('div');
    miniBar.className = 'bw-mini-bar';
    this.kitchenBarFillEl = document.createElement('div');
    this.kitchenBarFillEl.className = 'bw-mini-bar-fill';
    miniBar.appendChild(this.kitchenBarFillEl);
    kitchenPill.append(this.kitchenPctTextEl, miniBar);
    topStats.appendChild(kitchenPill);

    // Sparkle Dew counter
    const dewPill = document.createElement('div');
    dewPill.className = 'bw-pill bw-dew-pill';
    dewPill.dataset.testid = 'hud-sparkle-dew';
    const dewDot = document.createElement('span');
    dewDot.className = 'bw-dew-dot';
    dewDot.setAttribute('aria-hidden', 'true');
    this.dewValueEl = document.createElement('span');
    this.dewValueEl.textContent = '0 Dew';
    dewPill.append(dewDot, this.dewValueEl);
    topStats.appendChild(dewPill);

    // Brass Cogs pill (shown when > 0)
    this.cogPillEl = document.createElement('div');
    this.cogPillEl.className = 'bw-pill bw-cog-pill';
    this.cogPillEl.dataset.testid = 'hud-brass-cogs';
    this.cogPillEl.hidden = true;
    this.cogValueEl = document.createElement('span');
    this.cogValueEl.textContent = '⚙ 0';
    this.cogPillEl.appendChild(this.cogValueEl);
    topStats.appendChild(this.cogPillEl);

    // Golden Kettle Charms pill (shown when > 0)
    this.charmPillEl = document.createElement('div');
    this.charmPillEl.className = 'bw-pill bw-charm-pill';
    this.charmPillEl.dataset.testid = 'hud-kettle-charms';
    this.charmPillEl.hidden = true;
    this.charmValueEl = document.createElement('span');
    this.charmValueEl.textContent = '🔔 0';
    this.charmPillEl.appendChild(this.charmValueEl);
    topStats.appendChild(this.charmPillEl);

    // Proper Cuppa buff pill (visible while buff is active)
    this.cuppaPillEl = document.createElement('div');
    this.cuppaPillEl.className = 'bw-pill bw-cuppa-pill';
    this.cuppaPillEl.dataset.testid = 'hud-proper-cuppa';
    this.cuppaPillEl.hidden = true;
    const cuppaIconWrap = document.createElement('span');
    cuppaIconWrap.innerHTML = renderHerCupSvg(24);
    this.cuppaTimeEl = document.createElement('span');
    this.cuppaTimeEl.textContent = 'Proper Cuppa 4:00';
    this.cuppaPillEl.append(cuppaIconWrap, this.cuppaTimeEl);
    topStats.appendChild(this.cuppaPillEl);

    // Terrible Meal buff pill (stacks alongside Proper Cuppa!)
    this.mealPillEl = document.createElement('div');
    this.mealPillEl.className = 'bw-pill bw-meal-pill';
    this.mealPillEl.dataset.testid = 'hud-meal-buff';
    this.mealPillEl.hidden = true;
    this.mealTimeEl = document.createElement('span');
    this.mealTimeEl.textContent = '🍽 Bubble Boots 3:00';
    this.mealPillEl.appendChild(this.mealTimeEl);
    topStats.appendChild(this.mealPillEl);

    // Subtle autosave chip
    this.saveChipEl = document.createElement('span');
    this.saveChipEl.className = 'bw-pill bw-save-chip';
    this.saveChipEl.textContent = 'Saved';
    topStats.appendChild(this.saveChipEl);

    const topRight = document.createElement('div');
    topRight.className = 'bw-top-right';

    if (isPreview) {
      const previewPill = document.createElement('div');
      previewPill.className = 'bw-preview-pill';
      previewPill.dataset.testid = 'preview-pill';
      previewPill.setAttribute('role', 'status');
      const dot = document.createElement('span');
      dot.className = 'bw-preview-dot';
      dot.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.textContent = 'PREVIEW';
      previewPill.append(dot, label);
      topRight.appendChild(previewPill);
    }

    const almanacBtn = document.createElement('button');
    almanacBtn.type = 'button';
    almanacBtn.className = 'bw-icon-btn';
    almanacBtn.dataset.testid = 'hud-almanac-btn';
    almanacBtn.setAttribute('aria-label', 'Open Farm Almanac and Island Map');
    almanacBtn.textContent = '📖 Map';
    almanacBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      if (this.almanacDrawer.isOpen()) {
        this.setAlmanacOpen(false);
      } else {
        this.callbacks.onOpenAlmanacRequest?.();
      }
    });
    topRight.appendChild(almanacBtn);

    this.menuBtnEl = document.createElement('button');
    this.menuBtnEl.type = 'button';
    this.menuBtnEl.className = 'bw-icon-btn';
    this.menuBtnEl.dataset.testid = 'hud-menu-btn';
    this.menuBtnEl.setAttribute('aria-label', 'Menu and Settings');
    this.menuBtnEl.textContent = '⚙ Menu';
    this.menuBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.setPauseOpen(!this.pauseOpen);
    });
    topRight.appendChild(this.menuBtnEl);

    topBar.append(topStats, topRight);
    this.root.appendChild(topBar);

    // -----------------------------------------------------------------------
    // 3. Targeted Surface Name + Live Clean % Pill
    // -----------------------------------------------------------------------
    this.targetWrapEl = document.createElement('div');
    this.targetWrapEl.className = 'bw-target-wrap';
    this.targetCardEl = document.createElement('div');
    this.targetCardEl.className = 'bw-target-card';
    this.targetCardEl.dataset.testid = 'hud-target-surface';

    const targetHeader = document.createElement('div');
    targetHeader.className = 'bw-target-header';
    this.targetNameEl = document.createElement('span');
    this.targetNameEl.className = 'bw-target-name';
    this.targetPctEl = document.createElement('span');
    this.targetPctEl.className = 'bw-target-pct';
    targetHeader.append(this.targetNameEl, this.targetPctEl);

    const targetTrack = document.createElement('div');
    targetTrack.className = 'bw-target-track';
    this.targetFillEl = document.createElement('div');
    this.targetFillEl.className = 'bw-target-fill';
    targetTrack.appendChild(this.targetFillEl);

    this.targetCardEl.append(targetHeader, targetTrack);
    this.targetWrapEl.appendChild(this.targetCardEl);
    this.root.appendChild(this.targetWrapEl);

    // -----------------------------------------------------------------------
    // 4. Non-Blocking Bram / Pip Dialogue Pill + Playful Catchphrase Reply
    // -----------------------------------------------------------------------
    const dialogueSlot = document.createElement('div');
    dialogueSlot.className = 'bw-dialogue-slot';

    this.dialoguePillEl = document.createElement('div');
    this.dialoguePillEl.className = 'bw-dialogue-pill';
    this.dialoguePillEl.dataset.testid = 'hud-dialogue-pill';
    this.dialoguePillEl.setAttribute('role', 'status');
    this.dialoguePillEl.setAttribute('aria-live', 'polite');

    this.dialogueAvatarEl = document.createElement('div');
    this.dialogueAvatarEl.className = 'bw-dialogue-avatar';
    const dialogueBody = document.createElement('div');
    dialogueBody.className = 'bw-dialogue-body';
    this.dialogueSpeakerEl = document.createElement('span');
    this.dialogueSpeakerEl.className = 'bw-dialogue-speaker';
    this.dialogueTextEl = document.createElement('span');
    this.dialogueTextEl.className = 'bw-dialogue-text';
    dialogueBody.append(this.dialogueSpeakerEl, this.dialogueTextEl);
    this.dialoguePillEl.append(this.dialogueAvatarEl, dialogueBody);

    this.aiReplyBtnEl = document.createElement('button');
    this.aiReplyBtnEl.type = 'button';
    this.aiReplyBtnEl.className = 'bw-reply-btn';
    this.aiReplyBtnEl.dataset.testid = 'hud-ai-reply-btn';
    this.aiReplyBtnEl.hidden = true;
    this.aiReplyBtnEl.textContent = `"${PERSONAL_DETAILS.aiCatchphrase.primaryLine}"`;
    this.aiReplyBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.aiReplyBtnEl.hidden = true;
      this.callbacks.onAiCatchphraseClick();
    });

    dialogueSlot.append(this.dialoguePillEl, this.aiReplyBtnEl);
    this.root.appendChild(dialogueSlot);

    // -----------------------------------------------------------------------
    // 5. Gentle Banner & Recovery Toast Stack (Top-Right, Clear of Top-Left)
    // -----------------------------------------------------------------------
    this.bannerStackEl = document.createElement('div');
    this.bannerStackEl.className = 'bw-banner-stack';
    this.root.appendChild(this.bannerStackEl);

    // -----------------------------------------------------------------------
    // 6. Floating Left Virtual Stick & Precision Aim Reticle
    // -----------------------------------------------------------------------
    this.stickRingEl = document.createElement('div');
    this.stickRingEl.className = 'bw-stick-ring';
    this.stickKnobEl = document.createElement('div');
    this.stickKnobEl.className = 'bw-stick-knob';
    this.aimReticleEl = document.createElement('div');
    this.aimReticleEl.className = 'bw-aim-reticle';
    this.root.append(this.stickRingEl, this.stickKnobEl, this.aimReticleEl);

    // -----------------------------------------------------------------------
    // 7. Right-Side Ergonomic Touch Action Cluster (>= 52 px targets)
    // -----------------------------------------------------------------------
    const actionCluster = document.createElement('div');
    actionCluster.className = 'bw-action-cluster';

    const contextRow = document.createElement('div');
    contextRow.className = 'bw-context-row';

    // Contextual Smart-Swap pill (e.g. "Sticky Glaze! Try Suds Cannon?")
    this.smartSwapBtnEl = document.createElement('button');
    this.smartSwapBtnEl.type = 'button';
    this.smartSwapBtnEl.className = 'bw-smart-swap-btn';
    this.smartSwapBtnEl.dataset.testid = 'hud-smart-swap-btn';
    this.smartSwapBtnEl.hidden = true;
    this.smartSwapBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      if (this.smartSwapTargetGadget) {
        this.callbacks.onEquipGadget?.(this.smartSwapTargetGadget);
      }
      this.hideSmartSwapPrompt();
    });
    contextRow.appendChild(this.smartSwapBtnEl);

    // Dynamic Stage 2 contextual action button (Dutch Door, Workbench, Meals, Harvest, Pet Barnaby, Shrine)
    this.contextActionBtnEl = document.createElement('button');
    this.contextActionBtnEl.type = 'button';
    this.contextActionBtnEl.className = 'bw-context-btn';
    this.contextActionBtnEl.dataset.testid = 'hud-context-action-btn';
    this.contextActionBtnEl.hidden = true;
    this.contextActionBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.callbacks.onContextActionClick?.();
    });
    contextRow.appendChild(this.contextActionBtnEl);

    // Inline 1-tap seed picker when standing near a clean empty farm bed
    this.plantPickerEl = document.createElement('div');
    this.plantPickerEl.className = 'bw-plant-picker';
    this.plantPickerEl.dataset.testid = 'hud-plant-picker';
    this.plantPickerEl.hidden = true;
    contextRow.appendChild(this.plantPickerEl);

    // Contextual Swap Tea Cups pill showing Her Mint-Green Bee Mug vs His Tall Striped Tin Tankard
    this.teaBtnEl = document.createElement('button');
    this.teaBtnEl.type = 'button';
    this.teaBtnEl.className = 'bw-tea-btn';
    this.teaBtnEl.dataset.testid = 'hud-tea-swap-btn';
    this.teaBtnEl.hidden = true;

    const cupsPair = document.createElement('span');
    cupsPair.className = 'bw-tea-cups-pair';
    cupsPair.innerHTML = `${renderHerCupSvg(34)}${renderHisCupSvg(34)}`;

    const teaCopy = document.createElement('span');
    teaCopy.className = 'bw-tea-copy';
    this.teaTitleEl = document.createElement('span');
    this.teaTitleEl.textContent = 'Swap Tea Cups';
    this.teaSubEl = document.createElement('span');
    this.teaSubEl.className = 'bw-tea-sub';
    this.teaSubEl.textContent = `${PERSONAL_DETAILS.herCup.shortLabel} ⇄ ${PERSONAL_DETAILS.hisCup.shortLabel}`;
    teaCopy.append(this.teaTitleEl, this.teaSubEl);

    this.teaBtnEl.append(cupsPair, teaCopy);
    this.teaBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.callbacks.onTeaSwapClick();
    });
    contextRow.appendChild(this.teaBtnEl);

    // Pip's Ping button (>= 85% clean)
    this.pingBtnEl = document.createElement('button');
    this.pingBtnEl.type = 'button';
    this.pingBtnEl.className = 'bw-ping-btn';
    this.pingBtnEl.dataset.testid = 'hud-pip-ping-btn';
    this.pingBtnEl.hidden = true;
    this.pingBtnEl.textContent = "✨ Pip's Ping";
    this.pingBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.callbacks.onPipPingClick();
    });
    contextRow.appendChild(this.pingBtnEl);

    // Spray Lock toggle + 1-thumb Kettle-Hopper button + Big Ergonomic Spray Hold button
    const sprayRow = document.createElement('div');
    sprayRow.className = 'bw-spray-row';

    this.hopBtnEl = document.createElement('button');
    this.hopBtnEl.type = 'button';
    this.hopBtnEl.className = 'bw-hop-btn';
    this.hopBtnEl.dataset.testid = 'hud-hop-btn';
    this.hopBtnEl.setAttribute('aria-label', 'Kettle-Hop jump');
    this.hopBtnEl.hidden = true;
    this.hopBtnEl.textContent = '☁ Hop';
    this.hopBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.callbacks.onHopClick?.();
    });

    this.sprayLockBtnEl = document.createElement('button');
    this.sprayLockBtnEl.type = 'button';
    this.sprayLockBtnEl.className = 'bw-spray-lock-btn';
    this.sprayLockBtnEl.dataset.testid = 'hud-spray-lock-btn';
    this.sprayLockBtnEl.setAttribute('aria-pressed', 'false');
    this.sprayLockBtnEl.textContent = 'Lock';
    this.sprayLockBtnEl.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.callbacks.onUiTap?.();
      this.callbacks.onSprayLockToggle();
    });

    this.sprayBtnEl = document.createElement('button');
    this.sprayBtnEl.type = 'button';
    this.sprayBtnEl.className = 'bw-spray-btn';
    this.sprayBtnEl.dataset.testid = 'hud-spray-btn';
    this.sprayBtnEl.setAttribute('aria-label', 'Hold to spray water');
    this.sprayBtnEl.textContent = '💧 Spray';

    this.sprayBtnEl.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      this.sprayPointerId = ev.pointerId;
      try {
        this.sprayBtnEl.setPointerCapture(ev.pointerId);
      } catch {
        // Synthetic test events may skip capture
      }
      this.callbacks.onSprayHoldChange(true);
    });

    const releaseSpray = (ev: PointerEvent) => {
      if (this.sprayPointerId !== null && ev.pointerId !== this.sprayPointerId) return;
      ev.stopPropagation();
      this.sprayPointerId = null;
      try {
        if (this.sprayBtnEl.hasPointerCapture(ev.pointerId)) {
          this.sprayBtnEl.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // Ignore synthetic release errors
      }
      this.callbacks.onSprayHoldChange(false);
    };
    this.sprayBtnEl.addEventListener('pointerup', releaseSpray);
    this.sprayBtnEl.addEventListener('pointercancel', releaseSpray);

    sprayRow.append(this.hopBtnEl, this.sprayLockBtnEl, this.sprayBtnEl);

    // 1-tap bottom-right Gadget Tray (shown once >= 2 gadgets are unlocked)
    this.gadgetTrayEl = document.createElement('div');
    this.gadgetTrayEl.className = 'bw-gadget-tray';
    this.gadgetTrayEl.dataset.testid = 'hud-gadget-tray';
    this.gadgetTrayEl.hidden = true;

    actionCluster.append(contextRow, this.gadgetTrayEl, sprayRow);
    this.root.appendChild(actionCluster);

    // -----------------------------------------------------------------------
    // 8. Pause / Settings / Backup & Restore Drawer
    // -----------------------------------------------------------------------
    this.modalBackdropEl = document.createElement('div');
    this.modalBackdropEl.className = 'bw-modal-backdrop';
    this.modalBackdropEl.dataset.testid = 'hud-settings-drawer';
    this.modalBackdropEl.hidden = true;
    this.modalBackdropEl.addEventListener('click', (ev) => {
      if (ev.target === this.modalBackdropEl) {
        this.setPauseOpen(false);
      }
    });

    const drawer = document.createElement('section');
    drawer.className = 'bw-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', 'Bramblewick Menu and Settings');
    drawer.addEventListener('click', (ev) => ev.stopPropagation());

    const drawerHeader = document.createElement('div');
    drawerHeader.className = 'bw-drawer-header';
    const drawerTitle = document.createElement('h2');
    drawerTitle.className = 'bw-drawer-title';
    drawerTitle.textContent = 'Kitchen Menu & Comfort';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'bw-icon-btn';
    closeBtn.dataset.testid = 'drawer-close-btn';
    closeBtn.textContent = 'Resume';
    closeBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.setPauseOpen(false);
    });
    drawerHeader.append(drawerTitle, closeBtn);

    const drawerBody = document.createElement('div');
    drawerBody.className = 'bw-drawer-body';

    // -- Section A: Comfort & Controls --
    const comfortSec = this.createSection('Comfort & Controls');

    // Text Size
    const textScaleCol = document.createElement('div');
    textScaleCol.className = 'bw-setting-col';
    const textScaleLabel = document.createElement('span');
    textScaleLabel.className = 'bw-setting-label';
    textScaleLabel.textContent = 'Text Size';
    const textScaleGroup = document.createElement('div');
    textScaleGroup.className = 'bw-seg-group';
    const scaleOptions: readonly { readonly value: TextScaleOption; readonly label: string }[] = [
      { value: 'normal', label: 'Normal' },
      { value: 'large', label: 'Large' },
      { value: 'extra_large', label: 'Extra Large' },
    ];
    for (const opt of scaleOptions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bw-seg-btn';
      btn.dataset.testid = `setting-text-scale-${opt.value}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        this.callbacks.onUiTap?.();
        this.emitSettingsPatch({ textScale: opt.value });
      });
      this.textScaleBtns.set(opt.value, btn);
      textScaleGroup.appendChild(btn);
    }
    textScaleCol.append(textScaleLabel, textScaleGroup);
    comfortSec.appendChild(textScaleCol);

    // Camera Sensitivity
    const sensCol = document.createElement('div');
    sensCol.className = 'bw-setting-col';
    const sensTop = document.createElement('div');
    sensTop.className = 'bw-setting-row';
    const sensLabel = document.createElement('label');
    sensLabel.className = 'bw-setting-label';
    sensLabel.textContent = 'Camera Sensitivity';
    this.sensValueEl = document.createElement('span');
    this.sensValueEl.className = 'bw-setting-hint';
    sensTop.append(sensLabel, this.sensValueEl);
    this.sensSliderEl = document.createElement('input');
    this.sensSliderEl.type = 'range';
    this.sensSliderEl.className = 'bw-range';
    this.sensSliderEl.min = '0.4';
    this.sensSliderEl.max = '2.0';
    this.sensSliderEl.step = '0.1';
    this.sensSliderEl.dataset.testid = 'setting-camera-sens';
    this.sensSliderEl.addEventListener('input', () => {
      this.emitSettingsPatch({ cameraSensitivity: Number(this.sensSliderEl.value) });
    });
    sensCol.append(sensTop, this.sensSliderEl);
    comfortSec.appendChild(sensCol);

    // Toggles
    this.invertYBtnEl = this.createToggleRow(
      comfortSec,
      'Invert Camera Y',
      'Flip vertical look direction',
      'setting-invert-y',
      () => this.emitSettingsPatch({ invertCameraY: !this.settings.invertCameraY }),
    );
    this.washAssistBtnEl = this.createToggleRow(
      comfortSec,
      'Cosy Wash Assist (90% Snap)',
      'Surfaces sparkle spotless at 90% instead of 96%',
      'setting-wash-assist',
      () => this.emitSettingsPatch({ washAssist: !this.settings.washAssist }),
    );
    this.autoAimBtnEl = this.createToggleRow(
      comfortSec,
      'Auto-Aim Spray',
      'Gently guides water onto nearby grime',
      'setting-auto-aim',
      () => this.emitSettingsPatch({ autoAimSpray: !this.settings.autoAimSpray }),
    );
    this.reducedMotionBtnEl = this.createToggleRow(
      comfortSec,
      'Reduced Motion',
      'Calms celebration bounce and transitions',
      'setting-reduced-motion',
      () => this.emitSettingsPatch({ reducedMotion: !this.settings.reducedMotion }),
    );

    // Display Pace (Auto 120 / Cool & Cosy 60)
    const fpsCol = document.createElement('div');
    fpsCol.className = 'bw-setting-col';
    const fpsLabel = document.createElement('span');
    fpsLabel.className = 'bw-setting-label';
    fpsLabel.textContent = 'Display Pace';
    const fpsGroup = document.createElement('div');
    fpsGroup.className = 'bw-seg-group';
    const fpsOpts: readonly { readonly value: FrameRatePreference; readonly label: string }[] = [
      { value: 'auto_120', label: 'Auto (120 fps)' },
      { value: 'cosy_60', label: 'Cool & Cosy (60 fps)' },
    ];
    for (const opt of fpsOpts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bw-seg-btn';
      btn.dataset.testid = `setting-fps-${opt.value}`;
      btn.textContent = opt.label;
      btn.addEventListener('click', () => {
        this.callbacks.onUiTap?.();
        this.emitSettingsPatch({ frameRatePreference: opt.value });
      });
      this.fpsBtns.set(opt.value, btn);
      fpsGroup.appendChild(btn);
    }
    fpsCol.append(fpsLabel, fpsGroup);
    comfortSec.appendChild(fpsCol);

    // -- Section B: Sound --
    const soundSec = this.createSection('Sound');
    this.masterVolEl = this.createVolumeRow(soundSec, 'Master Volume', 'setting-vol-master', (v) =>
      this.emitSettingsPatch({ masterVolume: v }),
    );
    this.musicVolEl = this.createVolumeRow(soundSec, 'Cosy Music', 'setting-vol-music', (v) =>
      this.emitSettingsPatch({ musicVolume: v }),
    );
    this.sfxVolEl = this.createVolumeRow(soundSec, 'Water & Effects', 'setting-vol-sfx', (v) =>
      this.emitSettingsPatch({ sfxVolume: v }),
    );

    // -- Section C: Farm Save & Backup --
    const saveSec = this.createSection('Farm Save & Backup');

    const backupBtn = document.createElement('button');
    backupBtn.type = 'button';
    backupBtn.className = 'bw-action-btn is-primary';
    backupBtn.dataset.testid = 'btn-backup-farm';
    backupBtn.textContent = 'Back up my farm';
    backupBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      void this.handleBackupExportClick();
    });
    saveSec.appendChild(backupBtn);

    this.backupFileInputEl = document.createElement('input');
    this.backupFileInputEl.type = 'file';
    this.backupFileInputEl.accept = '.json,.bramblewick.json,application/json';
    this.backupFileInputEl.hidden = true;
    this.backupFileInputEl.dataset.testid = 'input-restore-file';
    this.backupFileInputEl.addEventListener('change', () => {
      const file = this.backupFileInputEl.files?.[0];
      this.backupFileInputEl.value = '';
      if (file) {
        void this.handleRestoreFileSelected(file);
      }
    });
    saveSec.appendChild(this.backupFileInputEl);

    const restoreBtn = document.createElement('button');
    restoreBtn.type = 'button';
    restoreBtn.className = 'bw-action-btn is-warm';
    restoreBtn.dataset.testid = 'btn-restore-farm';
    restoreBtn.textContent = 'Restore my farm';
    restoreBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.backupFileInputEl.click();
    });
    saveSec.appendChild(restoreBtn);

    // Friendly Restore Summary Preview Card
    this.restorePreviewCardEl = document.createElement('div');
    this.restorePreviewCardEl.className = 'bw-preview-card';
    this.restorePreviewCardEl.dataset.testid = 'restore-preview-card';
    this.restorePreviewCardEl.hidden = true;
    this.restorePreviewTextEl = document.createElement('p');
    this.restorePreviewTextEl.className = 'bw-toast-msg';
    const restoreRow = document.createElement('div');
    restoreRow.className = 'bw-btn-row';
    const confirmRestoreBtn = document.createElement('button');
    confirmRestoreBtn.type = 'button';
    confirmRestoreBtn.className = 'bw-small-btn is-primary';
    confirmRestoreBtn.dataset.testid = 'btn-confirm-restore';
    confirmRestoreBtn.textContent = 'Restore this farm';
    confirmRestoreBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      void this.handleConfirmRestore();
    });
    const cancelRestoreBtn = document.createElement('button');
    cancelRestoreBtn.type = 'button';
    cancelRestoreBtn.className = 'bw-small-btn';
    cancelRestoreBtn.dataset.testid = 'btn-cancel-restore';
    cancelRestoreBtn.textContent = 'Cancel';
    cancelRestoreBtn.addEventListener('click', () => {
      this.pendingRestoreToken = null;
      this.restorePreviewCardEl.hidden = true;
      if (this.recoveryRequired) {
        this.setPauseOpen(false);
        this.recoveryBackdropEl.hidden = false;
      }
    });
    restoreRow.append(cancelRestoreBtn, confirmRestoreBtn);
    this.restorePreviewCardEl.append(this.restorePreviewTextEl, restoreRow);
    saveSec.appendChild(this.restorePreviewCardEl);

    // New Game (keeps settings!)
    const newGameBtn = document.createElement('button');
    newGameBtn.type = 'button';
    newGameBtn.className = 'bw-action-btn is-danger';
    newGameBtn.dataset.testid = 'btn-new-game';
    newGameBtn.textContent = 'New Game';
    newGameBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.newGameConfirmCardEl.hidden = false;
    });
    saveSec.appendChild(newGameBtn);

    this.newGameConfirmCardEl = document.createElement('div');
    this.newGameConfirmCardEl.className = 'bw-preview-card';
    this.newGameConfirmCardEl.dataset.testid = 'new-game-confirm-card';
    this.newGameConfirmCardEl.hidden = true;
    const ngMsg = document.createElement('p');
    ngMsg.className = 'bw-toast-msg';
    ngMsg.textContent = 'Start a fresh gravy-splattered Kitchen? Your comfort and sound settings will stay untouched.';
    const ngRow = document.createElement('div');
    ngRow.className = 'bw-btn-row';
    const ngCancel = document.createElement('button');
    ngCancel.type = 'button';
    ngCancel.className = 'bw-small-btn';
    ngCancel.textContent = 'Keep playing';
    ngCancel.addEventListener('click', () => {
      this.newGameConfirmCardEl.hidden = true;
    });
    const ngConfirm = document.createElement('button');
    ngConfirm.type = 'button';
    ngConfirm.className = 'bw-small-btn is-primary';
    ngConfirm.dataset.testid = 'btn-confirm-new-game';
    ngConfirm.textContent = 'Start Fresh';
    ngConfirm.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.newGameConfirmCardEl.hidden = true;
      void this.callbacks.onNewGameConfirm().then(() => {
        this.setPauseOpen(false);
        this.showInfoToast('Fresh Kitchen ready — settings preserved!', 'sage', 3600);
      });
    });
    ngRow.append(ngCancel, ngConfirm);
    this.newGameConfirmCardEl.append(ngMsg, ngRow);
    saveSec.appendChild(this.newGameConfirmCardEl);

    const controlsNote = document.createElement('p');
    controlsNote.className = 'bw-controls-note';
    controlsNote.textContent =
      'Touch: bottom-left thumb moves, scrub any grimy item with 1 finger to wash directly, drag clean walls or use 2 fingers to look, tap Hop when Kettle-Hopper is unlocked. Apple Pencil points & sprays directly. Keyboard: WASD/Arrows, Left-Click/Space spray, Right-Drag look, E interact, F hop, Q Pip Ping.';
    saveSec.appendChild(controlsNote);

    drawerBody.append(comfortSec, soundSec, saveSec);
    drawer.append(drawerHeader, drawerBody);
    this.modalBackdropEl.appendChild(drawer);
    this.root.appendChild(this.modalBackdropEl);

    // -----------------------------------------------------------------------
    // 9. All-Slots-Corrupt Calm Recovery Modal (never deletes corrupt slots)
    // -----------------------------------------------------------------------
    this.recoveryBackdropEl = document.createElement('div');
    this.recoveryBackdropEl.className = 'bw-recovery-backdrop';
    this.recoveryBackdropEl.dataset.testid = 'all-slots-corrupt-modal';
    this.recoveryBackdropEl.hidden = true;

    const recCard = document.createElement('div');
    recCard.className = 'bw-recovery-card';
    recCard.setAttribute('role', 'dialog');
    recCard.setAttribute('aria-modal', 'true');
    const recTitle = document.createElement('h2');
    recTitle.textContent = "Pip couldn't read your saved slots";
    const recBody = document.createElement('p');
    recBody.textContent =
      'Nothing has been deleted. You can restore a backup file from Files, or start a fresh Kitchen (your settings stay safe).';
    const recRestoreBtn = document.createElement('button');
    recRestoreBtn.type = 'button';
    recRestoreBtn.className = 'bw-action-btn is-primary';
    recRestoreBtn.textContent = 'Restore from Backup File';
    recRestoreBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.backupFileInputEl.click();
    });
    const recFreshBtn = document.createElement('button');
    recFreshBtn.type = 'button';
    recFreshBtn.className = 'bw-action-btn is-warm';
    recFreshBtn.textContent = 'Start a Fresh Farm';
    recFreshBtn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      this.hideAllSlotsCorruptModal();
      void this.callbacks.onNewGameConfirm();
    });
    recCard.append(recTitle, recBody, recRestoreBtn, recFreshBtn);
    this.recoveryBackdropEl.appendChild(recCard);
    this.root.appendChild(this.recoveryBackdropEl);

    // -----------------------------------------------------------------------
    // 10. Stage 2 Drawers (Bram's Workbench & Bram's Terrible Meals)
    // -----------------------------------------------------------------------
    this.workbenchDrawer = new WorkbenchDrawer(this.root, {
      onCraftOrUpgradeGadget: (gadgetId) => this.callbacks.onCraftOrUpgradeGadget?.(gadgetId),
      onUnlockSpruceUp: (id) => this.callbacks.onUnlockSpruceUp?.(id),
      onClose: () => this.syncModalPauseState(),
      onUiTap: () => this.callbacks.onUiTap?.(),
    });

    this.mealsDrawer = new MealsDrawer(this.root, {
      onCookMeal: (mealId) => this.callbacks.onCookMeal?.(mealId),
      onClose: () => this.syncModalPauseState(),
      onUiTap: () => this.callbacks.onUiTap?.(),
    });

    this.almanacDrawer = new AlmanacDrawer(this.root, {
      onFastTravel: (zoneId) => this.callbacks.onFastTravel?.(zoneId),
      onClose: () => this.syncModalPauseState(),
      onUiTap: () => this.callbacks.onUiTap?.(),
    });

    this.endingOverlay = new EndingOverlay(this.root, {
      onKeepPlaying: () => {
        this.syncModalPauseState();
        this.callbacks.onEndingKeepPlaying?.();
      },
      onUiTap: () => this.callbacks.onUiTap?.(),
    });

    window.addEventListener('resize', this.handleWindowResize);
    this.applySettings(this.settings);
    this.syncTopHudClearance();
  }

  private readonly handleWindowResize = (): void => {
    this.syncTopHudClearance();
  };

  /**
   * Measures the wrapped top HUD bar bottom edge so Target Progress pill &
   * toast stack NEVER overlap 2-buff / 3-row headers in portrait 834x1194 (#106/#108).
   */
  public syncTopHudClearance(): void {
    const rect = this.topBarEl.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > 0) {
      const clearTop = Math.ceil(rect.bottom + 10);
      this.root.style.setProperty('--bw-top-hud-clear', `${clearTop}px`);
    }
  }

  public setLoadingProgress(progress01: number, statusText: string): void {
    const pct = Math.max(5, Math.min(100, Math.round(progress01 * 100)));
    this.loaderFillEl.style.width = `${pct}%`;
    this.loaderStatusEl.textContent = statusText;
  }

  public hideLoadingScreen(): void {
    this.loaderEl.classList.add('is-hidden');
    this.loaderEl.setAttribute('aria-hidden', 'true');
    if (this.settings.reducedMotion) {
      this.loaderEl.hidden = true;
      return;
    }
    window.setTimeout(() => {
      if (!this.disposed) {
        this.loaderEl.hidden = true;
      }
    }, 300);
  }

  public applySettings(settings: PlayerSettings): void {
    this.settings = settings;
    this.root.dataset.textScale = settings.textScale;
    this.root.dataset.reducedMotion = String(settings.reducedMotion);

    for (const [value, btn] of this.textScaleBtns) {
      btn.classList.toggle('is-selected', value === settings.textScale);
      btn.setAttribute('aria-pressed', String(value === settings.textScale));
    }
    for (const [value, btn] of this.fpsBtns) {
      btn.classList.toggle('is-selected', value === settings.frameRatePreference);
      btn.setAttribute('aria-pressed', String(value === settings.frameRatePreference));
    }

    this.sensSliderEl.value = settings.cameraSensitivity.toFixed(1);
    this.sensValueEl.textContent = `${settings.cameraSensitivity.toFixed(1)}×`;

    this.syncToggleBtn(this.invertYBtnEl, settings.invertCameraY);
    this.syncToggleBtn(this.washAssistBtnEl, settings.washAssist);
    this.syncToggleBtn(this.autoAimBtnEl, settings.autoAimSpray);
    this.syncToggleBtn(this.reducedMotionBtnEl, settings.reducedMotion);

    this.masterVolEl.value = String(Math.round(settings.masterVolume * 100));
    this.musicVolEl.value = String(Math.round(settings.musicVolume * 100));
    this.sfxVolEl.value = String(Math.round(settings.sfxVolume * 100));
  }

  public setInputMode(mode: ActiveInputMode): void {
    this.root.dataset.inputMode = mode;
  }

  public updateVirtualStick(stick: VirtualStickVisualState): void {
    if (!stick.active) {
      this.stickRingEl.classList.remove('is-active');
      this.stickKnobEl.classList.remove('is-active');
      return;
    }
    this.stickRingEl.style.left = `${stick.originX}px`;
    this.stickRingEl.style.top = `${stick.originY}px`;
    this.stickKnobEl.style.left = `${stick.knobX}px`;
    this.stickKnobEl.style.top = `${stick.knobY}px`;
    this.stickRingEl.classList.add('is-active');
    this.stickKnobEl.classList.add('is-active');
  }

  public updateAimReticle(visible: boolean, ndcX: number, ndcY: number, pressure: number): void {
    if (!visible) {
      this.aimReticleEl.classList.remove('is-visible');
      return;
    }
    const px = ((ndcX + 1) * 0.5) * window.innerWidth;
    const py = ((1 - ndcY) * 0.5) * window.innerHeight;
    const scale = 0.72 + Math.max(0, Math.min(1, pressure)) * 0.65;
    this.aimReticleEl.style.left = `${px}px`;
    this.aimReticleEl.style.top = `${py}px`;
    this.aimReticleEl.style.transform = `scale(${scale.toFixed(2)})`;
    this.aimReticleEl.classList.add('is-visible');
  }

  public setSprayingState(spraying: boolean, locked: boolean): void {
    this.sprayBtnEl.classList.toggle('is-spraying', spraying);
    if (spraying) {
      this.sprayBtnEl.classList.remove('is-pulse-hint');
    }
    this.sprayLockBtnEl.classList.toggle('is-active', locked);
    this.sprayLockBtnEl.setAttribute('aria-pressed', String(locked));
    this.sprayLockBtnEl.textContent = locked ? 'Locked' : 'Lock';
  }

  public setFirstSprayHint(active: boolean): void {
    this.sprayBtnEl.classList.toggle('is-pulse-hint', active);
  }

  public setHopButtonVisible(visible: boolean): void {
    this.hopBtnEl.hidden = !visible;
  }

  public setHopActive(active: boolean): void {
    this.hopBtnEl.classList.toggle('is-hopping', active);
  }

  public updateHudStats(stats: HudStatsSnapshot): void {
    const pct = Math.max(0, Math.min(100, Math.round(stats.kitchenCleanPct)));
    const zoneLabel = stats.zoneLabel ?? 'Kitchen';
    this.kitchenPctTextEl.textContent =
      stats.totalSurfaces > 0
        ? `${zoneLabel} ${pct}% (${stats.spotlessCount}/${stats.totalSurfaces})`
        : `${zoneLabel} ${pct}%`;
    this.kitchenBarFillEl.style.width = `${pct}%`;
    this.dewValueEl.textContent = `${stats.sparkleDew} Dew`;

    const cogs = stats.brassCogs ?? 0;
    this.cogPillEl.hidden = cogs <= 0;
    if (cogs > 0) {
      this.cogValueEl.textContent = `⚙ ${cogs}`;
    }

    const charms = stats.goldenKettleCharms ?? 0;
    this.charmPillEl.hidden = charms <= 0;
    if (charms > 0) {
      this.charmValueEl.textContent = `🔔 ${charms}`;
    }

    if (stats.properCuppaRemainingSec !== null && stats.properCuppaRemainingSec > 0) {
      this.cuppaPillEl.hidden = false;
      this.cuppaTimeEl.textContent = `Proper Cuppa ${formatShortTime(stats.properCuppaRemainingSec)}`;
    } else {
      this.cuppaPillEl.hidden = true;
    }

    if (stats.mealBuff && stats.mealBuff.remainingSec > 0) {
      this.mealPillEl.hidden = false;
      this.mealTimeEl.textContent = `🍽 ${stats.mealBuff.label} ${formatShortTime(stats.mealBuff.remainingSec)}`;
    } else {
      this.mealPillEl.hidden = true;
    }

    this.syncTopHudClearance();
  }

  public setGadgetTray(items: readonly GadgetTrayItem[]): void {
    if (items.length < 2) {
      this.gadgetTrayEl.hidden = true;
      return;
    }
    this.gadgetTrayEl.hidden = false;
    this.gadgetTrayEl.dataset.count = String(items.length);
    this.gadgetTrayEl.classList.toggle('is-grid', items.length >= 5);
    this.gadgetTrayEl.classList.toggle('is-grid-4', items.length >= 7);
    this.gadgetTrayEl.replaceChildren();
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bw-gadget-btn${item.equipped ? ' is-active' : ''}`;
      btn.dataset.testid = `hud-gadget-${item.gadgetId}`;
      btn.setAttribute('aria-pressed', String(item.equipped));
      const main = document.createElement('span');
      main.textContent = `${item.icon} ${item.shortLabel}`;
      const tier = document.createElement('span');
      tier.className = 'bw-gadget-tier';
      tier.textContent = `Mk ${item.tier}`;
      btn.append(main, tier);
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.callbacks.onUiTap?.();
        this.callbacks.onEquipGadget?.(item.gadgetId);
      });
      this.gadgetTrayEl.appendChild(btn);
    }
  }

  public showSmartSwapPrompt(prompt: SmartSwapPromptSnapshot, durationMs = 4500): void {
    if (this.smartSwapHideTimer !== null) {
      window.clearTimeout(this.smartSwapHideTimer);
      this.smartSwapHideTimer = null;
    }
    if (!prompt.visible) {
      this.hideSmartSwapPrompt();
      return;
    }
    this.smartSwapTargetGadget = prompt.targetGadgetId;
    this.smartSwapBtnEl.textContent = prompt.label;
    this.smartSwapBtnEl.hidden = false;
    this.smartSwapHideTimer = window.setTimeout(() => {
      this.hideSmartSwapPrompt();
    }, durationMs);
  }

  public hideSmartSwapPrompt(): void {
    if (this.smartSwapHideTimer !== null) {
      window.clearTimeout(this.smartSwapHideTimer);
      this.smartSwapHideTimer = null;
    }
    this.smartSwapTargetGadget = null;
    this.smartSwapBtnEl.hidden = true;
  }

  public setContextAction(action: ContextActionSnapshot): void {
    this.contextActionBtnEl.hidden = !action.visible;
    if (!action.visible) return;
    this.contextActionBtnEl.textContent = action.label;
    this.contextActionBtnEl.dataset.actionKind = action.testIdSuffix ?? '';
  }

  public setPlantSeedPicker(options: readonly PlantSeedOption[] | null): void {
    if (!options || options.length === 0) {
      this.plantPickerEl.hidden = true;
      return;
    }
    this.plantPickerEl.hidden = false;
    this.plantPickerEl.replaceChildren();
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bw-plant-btn';
      btn.dataset.testid = `hud-plant-${opt.cropId}`;
      btn.textContent = `🌱 Plant ${opt.label}`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.callbacks.onUiTap?.();
        this.callbacks.onPlantSeedClick?.(opt.cropId);
      });
      this.plantPickerEl.appendChild(btn);
    }
  }

  public setWorkbenchOpen(open: boolean, model?: WorkbenchViewModel): void {
    if (open) {
      this.dismissNonCriticalToastsForDrawer();
      if (this.pauseOpen) this.setPauseOpen(false);
      if (this.mealsDrawer.isOpen()) this.mealsDrawer.setOpen(false);
      if (this.almanacDrawer.isOpen()) this.almanacDrawer.setOpen(false);
      if (model) this.workbenchDrawer.render(model);
    }
    this.workbenchDrawer.setOpen(open);
    this.syncModalPauseState();
  }

  public renderWorkbench(model: WorkbenchViewModel): void {
    this.workbenchDrawer.render(model);
  }

  public isWorkbenchOpen(): boolean {
    return this.workbenchDrawer.isOpen();
  }

  public setMealsOpen(open: boolean, meals?: readonly TerribleMealCardModel[]): void {
    if (open) {
      this.dismissNonCriticalToastsForDrawer();
      if (this.pauseOpen) this.setPauseOpen(false);
      if (this.workbenchDrawer.isOpen()) this.workbenchDrawer.setOpen(false);
      if (this.almanacDrawer.isOpen()) this.almanacDrawer.setOpen(false);
      if (meals) this.mealsDrawer.render(meals);
    }
    this.mealsDrawer.setOpen(open);
    this.syncModalPauseState();
  }

  public renderMeals(meals: readonly TerribleMealCardModel[]): void {
    this.mealsDrawer.render(meals);
  }

  public isMealsOpen(): boolean {
    return this.mealsDrawer.isOpen();
  }

  public setAlmanacOpen(open: boolean, model?: AlmanacViewModel): void {
    if (open) {
      this.dismissNonCriticalToastsForDrawer();
      if (this.pauseOpen) this.setPauseOpen(false);
      if (this.workbenchDrawer.isOpen()) this.workbenchDrawer.setOpen(false);
      if (this.mealsDrawer.isOpen()) this.mealsDrawer.setOpen(false);
      if (model) this.almanacDrawer.render(model);
    }
    this.almanacDrawer.setOpen(open);
    this.syncModalPauseState();
  }

  public renderAlmanac(model: AlmanacViewModel): void {
    this.almanacDrawer.render(model);
  }

  public isAlmanacOpen(): boolean {
    return this.almanacDrawer.isOpen();
  }

  public isAnyDrawerOpen(): boolean {
    return (
      this.pauseOpen ||
      this.workbenchDrawer.isOpen() ||
      this.mealsDrawer.isOpen() ||
      this.almanacDrawer.isOpen() ||
      this.endingOverlay.isOpen()
    );
  }

  public openEndingOverlay(model: EndingViewModel): void {
    this.dismissNonCriticalToastsForDrawer();
    this.hideEndingReadyBanner();
    if (this.pauseOpen) this.setPauseOpen(false);
    if (this.workbenchDrawer.isOpen()) this.workbenchDrawer.setOpen(false);
    if (this.mealsDrawer.isOpen()) this.mealsDrawer.setOpen(false);
    if (this.almanacDrawer.isOpen()) this.almanacDrawer.setOpen(false);
    this.endingOverlay.show(model);
    this.syncModalPauseState();
  }

  public closeEndingOverlay(): void {
    if (!this.endingOverlay.isOpen()) return;
    this.endingOverlay.close();
    this.syncModalPauseState();
  }

  public isEndingOverlayOpen(): boolean {
    return this.endingOverlay.isOpen();
  }

  public showClimaxPhaseToast(phaseNum: number, title: string, detail: string): void {
    const toast = this.createToast(`✨ Climax Phase ${phaseNum}/3 — ${title}: ${detail}`, 'warm', [
      { label: 'Onward!', primary: true, onClick: () => toast.remove() },
    ]);
    toast.dataset.testid = `toast-climax-phase-${phaseNum}`;
  }

  public showEndingReadyBanner(onGoToKitchen: () => void): void {
    if (this.endingReadyBannerEl) return;
    const toast = this.createToast(
      `🍲 Sunday Roast 2.0 powered down with a daisy on top! Bram has Honest Leek & Potato Soup and your ${PERSONAL_DETAILS.herCup.name} waiting in the Kitchen!`,
      'warm',
      [
        {
          label: 'Join Bram in Kitchen →',
          primary: true,
          onClick: () => {
            this.hideEndingReadyBanner();
            onGoToKitchen();
          },
        },
      ],
    );
    toast.dataset.testid = 'banner-ending-ready';
    this.endingReadyBannerEl = toast;
  }

  public hideEndingReadyBanner(): void {
    this.endingReadyBannerEl?.remove();
    this.endingReadyBannerEl = null;
  }

  public showCreatureRescuedToast(animalName: string, bonusNote: string): void {
    const toast = this.createToast(`🐾 ${animalName} is spotless! ${bonusNote}`, 'warm', [
      { label: 'Adorable!', primary: true, onClick: () => toast.remove() },
    ]);
    toast.dataset.testid = 'toast-creature-rescued';
  }

  public showShrineCompletedToast(shrineName: string, dewReward: number, extraNote?: string): void {
    const suffix = extraNote ? ` ${extraNote}` : '';
    const toast = this.createToast(
      `🔔 ${shrineName} Complete! Golden Kettle Charm earned (+${dewReward} Dew)!${suffix}`,
      'warm',
      [{ label: 'Lovely!', primary: true, onClick: () => toast.remove() }],
    );
    toast.dataset.testid = 'toast-shrine-complete';
  }

  public showCurioTeacupToast(cupName: string, totalFound: number): void {
    const cupWord = totalFound === 1 ? 'teacup' : 'teacups';
    const toast = this.createToast(
      `☕ Found "${cupName}"! Placed on your Kitchen Tea-Shelf (${totalFound} ${cupWord} collected).`,
      'warm',
      [{ label: 'Charming!', primary: true, onClick: () => toast.remove() }],
    );
    toast.dataset.testid = 'toast-curio-found';
  }

  public showRegionRestoredToast(regionName: string): void {
    const toast = this.createToast(
      `✨ ${regionName} gleams spotless! A fresh breeze sweeps across Bramblewick!`,
      'warm',
      [{ label: 'Wonderful!', primary: true, onClick: () => toast.remove() }],
    );
    toast.dataset.testid = 'toast-region-restored';
  }

  public showStickyNoteToast(title: string, text: string): void {
    const toast = this.createToast(`📝 Bram's Note — ${title}: "${text}"`, 'sage', [
      { label: 'Tuck away', primary: true, onClick: () => toast.remove() },
    ]);
    toast.dataset.testid = 'toast-sticky-note';
  }

  public showHarbourNotebookToast(title: string, text: string): void {
    const toast = this.createToast(`📓 ${title}: "${text}"`, 'warm', [
      { label: 'Keep safe', primary: true, onClick: () => toast.remove() },
    ]);
    toast.dataset.testid = 'toast-harbour-notebook';
  }

  public showPipConfessionToast(title: string, text: string): void {
    const toast = this.createToast(`🫖 ${title}: "${text}"`, 'warm', [
      { label: 'Sweet Pip ♥', primary: true, onClick: () => toast.remove() },
    ]);
    toast.dataset.testid = 'toast-pip-confession';
  }

  public updateTargetSurface(target: TargetSurfaceSnapshot | null): void {
    if (!target) {
      this.targetWrapEl.classList.remove('is-visible');
      return;
    }
    const pct = target.spotless ? 100 : Math.max(0, Math.min(99, Math.round(target.cleanRatio * 100)));
    this.targetNameEl.textContent = target.displayName;
    this.targetPctEl.textContent = target.spotless ? 'Spotless ✨' : `${pct}%`;
    this.targetFillEl.style.width = `${pct}%`;
    this.targetCardEl.classList.toggle('is-spotless', target.spotless);
    this.targetWrapEl.classList.add('is-visible');
  }

  public setTeaPrompt(state: TeaPromptSnapshot): void {
    this.teaBtnEl.hidden = !state.visible;
    if (!state.visible) return;
    if (state.endingCompleted) {
      const swapWord = state.totalSwaps === 1 ? 'clink' : 'clinks';
      this.teaTitleEl.textContent = `Cheers! ${PERSONAL_DETAILS.herCup.shortLabel}`;
      this.teaSubEl.textContent = `${PERSONAL_DETAILS.herCup.name} first try ✨ (${state.totalSwaps} ${swapWord})`;
    } else if (state.wrongCupServed) {
      this.teaTitleEl.textContent = 'Swap Tea Cups';
      this.teaSubEl.textContent = `Claim ${PERSONAL_DETAILS.herCup.shortLabel} ⇄ ${PERSONAL_DETAILS.hisCup.shortLabel}`;
    } else {
      const swapWord = state.totalSwaps === 1 ? 'swap' : 'swaps';
      this.teaTitleEl.textContent = 'Cheers! Proper Cuppa';
      this.teaSubEl.textContent = `${PERSONAL_DETAILS.herCup.shortLabel} (${state.totalSwaps} ${swapWord})`;
    }
  }

  public setPipPingVisible(visible: boolean): void {
    this.pingBtnEl.hidden = !visible;
  }

  public showDialoguePill(
    speaker: 'bram' | 'pip' | 'maren',
    text: string,
    durationMs = 4500,
    options?: { readonly showAiReply?: boolean },
  ): void {
    if (this.dialogueHideTimer !== null) {
      window.clearTimeout(this.dialogueHideTimer);
      this.dialogueHideTimer = null;
    }
    const displaySpeaker = speaker === 'bram' ? 'Bram' : speaker === 'pip' ? 'Pip' : 'Maren';
    this.dialogueAvatarEl.innerHTML = renderSpeakerPortraitSvg(speaker, 38);
    this.dialogueSpeakerEl.textContent = displaySpeaker;
    this.dialogueTextEl.textContent = text;
    this.dialoguePillEl.classList.add('is-visible');
    this.aiReplyBtnEl.hidden = !options?.showAiReply;

    this.dialogueHideTimer = window.setTimeout(() => {
      this.clearDialoguePill();
    }, Math.max(2200, durationMs));
  }

  public clearDialoguePill(): void {
    if (this.dialogueHideTimer !== null) {
      window.clearTimeout(this.dialogueHideTimer);
      this.dialogueHideTimer = null;
    }
    this.dialoguePillEl.classList.remove('is-visible');
    this.aiReplyBtnEl.hidden = true;
  }

  public setPauseOpen(open: boolean): void {
    if (this.pauseOpen === open) return;
    if (open) {
      this.dismissNonCriticalToastsForDrawer();
      if (this.workbenchDrawer.isOpen()) this.workbenchDrawer.setOpen(false);
      if (this.mealsDrawer.isOpen()) this.mealsDrawer.setOpen(false);
      if (this.almanacDrawer.isOpen()) this.almanacDrawer.setOpen(false);
    }
    this.pauseOpen = open;
    this.modalBackdropEl.hidden = !open;
    if (!open) {
      this.newGameConfirmCardEl.hidden = true;
      this.restorePreviewCardEl.hidden = true;
      this.pendingRestoreToken = null;
      if (this.recoveryRequired) {
        this.recoveryBackdropEl.hidden = false;
      }
    }
    this.syncModalPauseState();
  }

  private syncModalPauseState(): void {
    const anyOpen = this.isAnyDrawerOpen();
    this.root.dataset.pauseOpen = String(anyOpen);
    this.callbacks.onPauseOpenChange(anyOpen);
  }

  public isPauseOpen(): boolean {
    return this.pauseOpen;
  }

  public setSaveIndicator(state: 'idle' | 'saving' | 'saved'): void {
    if (this.saveChipTimer !== null) {
      window.clearTimeout(this.saveChipTimer);
      this.saveChipTimer = null;
    }
    if (state === 'idle') {
      this.saveChipEl.classList.remove('is-visible');
      return;
    }
    this.saveChipEl.textContent = state === 'saving' ? 'Saving…' : 'Saved ✓';
    this.saveChipEl.classList.add('is-visible');
    if (state === 'saved') {
      this.saveChipTimer = window.setTimeout(() => {
        this.saveChipEl.classList.remove('is-visible');
      }, 1800);
    }
  }

  public showRecoveryToast(recoveredFromSavedAt?: string): void {
    const when = formatBackupDate(recoveredFromSavedAt);
    const toast = this.createToast(
      `Pip spotted a smudge on your newest save and opened your cosy backup from ${when}. Your farm is safe!`,
      'warm',
      [
        {
          label: 'Got it',
          primary: true,
          onClick: () => toast.remove(),
        },
      ],
    );
    toast.dataset.testid = 'toast-save-recovery';
  }

  public showStorageFullBanner(): void {
    if (this.storageFullToastEl) return;
    const toast = this.createToast(
      "Browser storage is full — tap 'Back up my farm' to save a safe copy to Files. Your older saves stay safe.",
      'warning',
      [
        {
          label: 'Back up my farm',
          primary: true,
          onClick: () => {
            void this.handleBackupExportClick();
          },
        },
        {
          label: 'Dismiss',
          onClick: () => this.hideStorageFullBanner(),
        },
      ],
    );
    toast.dataset.testid = 'banner-storage-full';
    this.storageFullToastEl = toast;
  }

  public hideStorageFullBanner(): void {
    this.storageFullToastEl?.remove();
    this.storageFullToastEl = null;
  }

  public showBackupReminderToast(savesSinceBackup: number): void {
    if (this.backupReminderToastEl) return;
    const toast = this.createToast(
      `Pip here — you've made ${savesSinceBackup} cosy saves since your last backup file. Want a spare copy in Files?`,
      'sage',
      [
        {
          label: 'Back up my farm',
          primary: true,
          onClick: () => {
            this.backupReminderToastEl?.remove();
            this.backupReminderToastEl = null;
            void this.handleBackupExportClick();
          },
        },
        {
          label: 'Later',
          onClick: () => {
            this.backupReminderToastEl?.remove();
            this.backupReminderToastEl = null;
            this.callbacks.onBackupReminderSnooze();
          },
        },
      ],
    );
    toast.dataset.testid = 'toast-backup-reminder';
    this.backupReminderToastEl = toast;
  }

  public showUpdateAvailableBanner(): void {
    if (this.updateBannerToastEl) return;
    const toast = this.createToast('A cosy Bramblewick update is ready next launch.', 'sage', [
      {
        label: 'Lovely',
        onClick: () => {
          this.updateBannerToastEl?.remove();
          this.updateBannerToastEl = null;
        },
      },
    ]);
    toast.dataset.testid = 'banner-update-ready';
    this.updateBannerToastEl = toast;
  }

  public showAllSlotsCorruptModal(): void {
    this.recoveryRequired = true;
    this.recoveryBackdropEl.hidden = false;
  }

  public hideAllSlotsCorruptModal(): void {
    this.recoveryRequired = false;
    this.recoveryBackdropEl.hidden = true;
  }

  public showKitchenSpotlessCelebration(): void {
    const toast = this.createToast(
      "✨ Every corner of the Farmhouse Kitchen gleams spotless! Gran's washer still has magic in it — treat yourself to a proper cuppa!",
      'warm',
      [
        {
          label: 'Lovely!',
          primary: true,
          onClick: () => toast.remove(),
        },
      ],
    );
    toast.dataset.testid = 'toast-kitchen-spotless';
  }

  public showInfoToast(message: string, tone: 'sage' | 'warm' | 'warning' = 'sage', durationMs = 4200): void {
    // Deduplicate identical active transient toasts & cap stack to avoid overlaying drawers (#82)
    for (const existing of this.transientToasts) {
      if (existing.dataset.toastKey === message) {
        this.removeTransientToast(existing);
      }
    }
    while (this.transientToasts.size >= 2) {
      const oldest = this.transientToasts.values().next().value;
      if (!oldest) break;
      this.removeTransientToast(oldest);
    }

    const toast = this.createToast(message, tone, []);
    toast.dataset.toastKey = message;
    this.transientToasts.add(toast);
    const timer = window.setTimeout(() => {
      this.removeTransientToast(toast);
    }, durationMs);
    this.transientToastTimers.set(toast, timer);
  }

  public clearTransientToasts(): void {
    for (const toast of Array.from(this.transientToasts)) {
      this.removeTransientToast(toast);
    }
  }

  /**
   * Dismisses transient info toasts and non-critical reminders (such as the
   * periodic backup reminder, since Settings already surfaces "Back up my farm")
   * whenever a drawer opens so no toast can intercept drawer controls (#156).
   */
  private dismissNonCriticalToastsForDrawer(): void {
    this.clearTransientToasts();
    if (this.backupReminderToastEl) {
      this.backupReminderToastEl.remove();
      this.backupReminderToastEl = null;
    }
    if (this.updateBannerToastEl) {
      this.updateBannerToastEl.remove();
      this.updateBannerToastEl = null;
    }
  }

  private removeTransientToast(toast: HTMLDivElement): void {
    const timer = this.transientToastTimers.get(toast);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.transientToastTimers.delete(toast);
    }
    this.transientToasts.delete(toast);
    toast.remove();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    window.removeEventListener('resize', this.handleWindowResize);
    this.clearTransientToasts();
    this.hideEndingReadyBanner();
    if (this.dialogueHideTimer !== null) window.clearTimeout(this.dialogueHideTimer);
    if (this.saveChipTimer !== null) window.clearTimeout(this.saveChipTimer);
    if (this.smartSwapHideTimer !== null) window.clearTimeout(this.smartSwapHideTimer);
    this.workbenchDrawer.dispose();
    this.mealsDrawer.dispose();
    this.almanacDrawer.dispose();
    this.endingOverlay.dispose();
    this.root.remove();
  }

  private createSection(title: string): HTMLElement {
    const sec = document.createElement('section');
    sec.className = 'bw-section';
    const heading = document.createElement('h3');
    heading.className = 'bw-section-title';
    heading.textContent = title;
    sec.appendChild(heading);
    return sec;
  }

  private createToggleRow(
    parent: HTMLElement,
    label: string,
    hint: string,
    testId: string,
    onToggle: () => void,
  ): HTMLButtonElement {
    const row = document.createElement('div');
    row.className = 'bw-setting-row';
    const copy = document.createElement('div');
    copy.className = 'bw-setting-col';
    const titleEl = document.createElement('span');
    titleEl.className = 'bw-setting-label';
    titleEl.textContent = label;
    const hintEl = document.createElement('span');
    hintEl.className = 'bw-setting-hint';
    hintEl.textContent = hint;
    copy.append(titleEl, hintEl);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bw-toggle-btn';
    btn.dataset.testid = testId;
    btn.addEventListener('click', () => {
      this.callbacks.onUiTap?.();
      onToggle();
    });
    row.append(copy, btn);
    parent.appendChild(row);
    return btn;
  }

  private createVolumeRow(
    parent: HTMLElement,
    label: string,
    testId: string,
    onChange: (value01: number) => void,
  ): HTMLInputElement {
    const col = document.createElement('div');
    col.className = 'bw-setting-col';
    const titleEl = document.createElement('label');
    titleEl.className = 'bw-setting-label';
    titleEl.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'bw-range';
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.dataset.testid = testId;
    input.addEventListener('input', () => {
      onChange(Number(input.value) / 100);
    });
    col.append(titleEl, input);
    parent.appendChild(col);
    return input;
  }

  private syncToggleBtn(btn: HTMLButtonElement, enabled: boolean): void {
    btn.setAttribute('aria-pressed', String(enabled));
    btn.textContent = enabled ? 'On' : 'Off';
  }

  private emitSettingsPatch(patch: Partial<PlayerSettings>): void {
    const next: PlayerSettings = {
      ...this.settings,
      ...patch,
      version: 1,
    };
    this.applySettings(next);
    this.callbacks.onSettingsChange(next);
  }

  private createToast(
    message: string,
    tone: 'sage' | 'warm' | 'warning',
    actions: readonly { readonly label: string; readonly primary?: boolean; readonly onClick: () => void }[],
  ): HTMLDivElement {
    const toast = document.createElement('div');
    toast.className = `bw-toast${tone === 'sage' ? ' is-sage' : tone === 'warning' ? ' is-warning' : ''}`;
    toast.setAttribute('role', 'status');

    const msg = document.createElement('p');
    msg.className = 'bw-toast-msg';
    msg.textContent = message;
    toast.appendChild(msg);

    if (actions.length > 0) {
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'bw-toast-actions';
      for (const act of actions) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `bw-small-btn${act.primary ? ' is-primary' : ''}`;
        btn.textContent = act.label;
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.callbacks.onUiTap?.();
          act.onClick();
        });
        actionsWrap.appendChild(btn);
      }
      toast.appendChild(actionsWrap);
    }

    this.bannerStackEl.appendChild(toast);
    return toast;
  }

  private async handleBackupExportClick(): Promise<void> {
    const res = await this.callbacks.onBackupExport();
    this.showInfoToast(res.message, res.ok ? 'sage' : 'warning', 4200);
  }

  private async handleRestoreFileSelected(file: File): Promise<void> {
    const parsed = await this.callbacks.onBackupParseFile(file);
    if (!parsed.ok) {
      this.pendingRestoreToken = null;
      this.restorePreviewCardEl.hidden = true;
      this.showInfoToast(parsed.message, 'warning', 5200);
      return;
    }

    this.pendingRestoreToken = parsed.token;
    const s = parsed.summary;
    const dateStr = formatBackupDate(s.exportedAt);
    const surfaceWord = s.cleanedSurfacesCount === 1 ? 'spotless surface' : 'spotless surfaces';
    const swapWord = s.mugSwapsCount === 1 ? 'tea swap' : 'tea swaps';
    this.restorePreviewTextEl.textContent =
      `Backup from ${dateStr} · ${s.cleanedSurfacesCount} ${surfaceWord} · ${s.mugSwapsCount} ${swapWord}. Restore this farm? (Your settings stay untouched.)`;
    this.restorePreviewCardEl.hidden = false;
    // Temporarily hide all-slots-corrupt backdrop so the drawer confirmation is 100% unobstructed
    if (this.recoveryRequired) {
      this.recoveryBackdropEl.hidden = true;
    }
    if (!this.pauseOpen) {
      this.setPauseOpen(true);
    }
    this.restorePreviewCardEl.scrollIntoView?.({ block: 'center' });
  }

  private async handleConfirmRestore(): Promise<void> {
    if (!this.pendingRestoreToken) return;
    const token = this.pendingRestoreToken;
    this.pendingRestoreToken = null;
    this.restorePreviewCardEl.hidden = true;
    const res = await this.callbacks.onBackupConfirmRestore(token);
    if (res.ok) {
      this.hideAllSlotsCorruptModal();
      this.setPauseOpen(false);
    } else if (this.recoveryRequired) {
      this.setPauseOpen(false);
      this.recoveryBackdropEl.hidden = false;
    }
    this.showInfoToast(res.message, res.ok ? 'sage' : 'warning', 4500);
  }
}
