import { AudioEngine } from '../audio/audioEngine';
import {
  ACTIVE_STORAGE_CONFIG,
  BackupReminderTracker,
  GameState,
  SaveStore,
  SettingsStore,
  WASH_THRESHOLDS,
  createFreshSaveData,
  exportFarmBackup,
  parseAndValidateBackup,
  type ActiveBuff,
  type ActiveInputMode,
  type BackupEnvelope,
  type GameEvent,
  type PlayerSettings,
  type RegionProgressSummary,
  type SaveRecoveryStatus,
  type SaveSlotId,
  type SaveWriteResult,
  type StorageConfig,
  type SurfaceMaskTier,
  type TeaRitualState,
  type Vec3Tuple,
} from '../core';
import { KITCHEN_SURFACE_MAP, KITCHEN_SURFACES } from '../data/kitchen';
import { PERSONAL_DETAILS } from '../data/personal';
import {
  APP_BUILD_ID,
  APP_CHANNEL,
  APP_VERSION,
  IS_PREVIEW,
  STORAGE_PREFIX,
  initBrowserAlmanac,
} from '../env';
import { InputManager } from '../input/inputManager';
import type { RendererPerfStats, WebGLMode } from '../render/renderer';
import { registerServiceWorker, type SwRegistrationHandle } from '../sw/register';
import { BramblewickHud, type TargetSurfaceSnapshot } from '../ui/hud';
import {
  mountStage1World,
  type NearbyInteraction,
  type Stage1WorldController,
  type WashAimHit,
  type WorldFrameSnapshot,
} from '../world/stage1World';

const FIRST_ACTIVE_WASH_AUTOSAVE_SEC = 2.5;
const ACTIVE_WASH_AUTOSAVE_SEC = 12;
const QUIET_WASH_AUTOSAVE_SEC = 1.2;
const WASH_TARGET_STICKY_SEC = 2.4;
const FLOOR_OVERSHOOT_GRACE_SEC = 0.35;
const AI_KEYWORD_REGEX = /\b(ai|neural|algorithm|operational|vision model|coefficient|squeegee|smart|model)\b/i;

const BRUSH_RADIUS_BY_TIER: Record<SurfaceMaskTier, number> = {
  small: 0.145,
  medium: 0.105,
  hero: 0.08,
};

export interface BramblewickSaveStatusSnapshot {
  readonly dbName: string;
  readonly storagePrefix: string;
  readonly loadStatus: SaveRecoveryStatus;
  readonly lastSlotId: SaveSlotId | null;
  readonly lastGeneration: number;
  readonly lastSaveOk: boolean | null;
  readonly lastSaveErrorKind: SaveWriteResult['errorKind'] | null;
  readonly persistenceState: boolean | null;
  readonly savesSinceBackup: number;
  readonly dirtyPending: boolean;
}

export interface BramblewickStateSnapshot {
  readonly ready: boolean;
  readonly paused: boolean;
  readonly frameCount: number;
  readonly inputMode: ActiveInputMode;
  readonly spraying: boolean;
  readonly regionProgress: RegionProgressSummary;
  readonly resources: {
    readonly sparkleDew: number;
    readonly brassCogs: number;
    readonly goldenKettleCharms: number;
  };
  readonly teaRitual: Readonly<TeaRitualState>;
  readonly activeBuffs: readonly ActiveBuff[];
  readonly playerPose: {
    readonly position: Vec3Tuple;
    readonly yawRad: number;
  };
  readonly activeTarget: TargetSurfaceSnapshot | null;
  readonly nearbyInteraction: NearbyInteraction | null;
  readonly settings: PlayerSettings;
}

/**
 * Clean, read-only / non-cheating inspection handle exposed on `window.__bramblewick`
 * to support automated playthrough checks and independent verification.
 */
export interface BramblewickInspectionHandle {
  readonly channel: 'preview' | 'release';
  readonly storagePrefix: 'bramblewick-preview' | 'bramblewick';
  readonly version: string;
  readonly buildId: string;
  readonly standalone: boolean;
  readonly almanacEnabled: boolean;
  readonly webglMode: WebGLMode;
  readonly getStateSnapshot: () => BramblewickStateSnapshot;
  readonly getPerfStats: () => RendererPerfStats | null;
  readonly getSaveStatus: () => BramblewickSaveStatusSnapshot;
  readonly getSurfaceIds: () => readonly string[];
  readonly getSurfaceCleanRatio: (surfaceId: string) => number;
  readonly getSurfaceScreenPoint: (
    surfaceId: string,
  ) => { readonly x: number; readonly y: number; readonly visible: boolean } | null;
  readonly flushSave: () => Promise<SaveWriteResult | null>;
}

declare global {
  interface Window {
    __bramblewick?: BramblewickInspectionHandle;
  }
}

export interface Stage1GameOptions {
  readonly storageConfig?: StorageConfig;
  readonly saveStore?: SaveStore;
  readonly settingsStore?: SettingsStore;
  readonly backupReminder?: BackupReminderTracker;
  readonly worldFactory?: (
    container: HTMLElement,
    initialSettings: PlayerSettings,
  ) => Stage1WorldController;
  readonly skipServiceWorker?: boolean;
}

export interface Stage1GameHandle {
  readonly ready: Promise<void>;
  readonly flushSave: () => Promise<SaveWriteResult | null>;
  readonly getInspectionHandle: () => BramblewickInspectionHandle;
  readonly dispose: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Mounts the complete playable Stage 1 Bramblewick Farmhouse Kitchen washing toy
 * inside `container`, wiring core storage/state + 3D world + iPad-first input +
 * procedural Web Audio + warm storybook HUD.
 */
export function mountStage1Game(
  container: HTMLElement,
  options: Stage1GameOptions = {},
): Stage1GameHandle {
  const { standalone, almanacEnabled } = initBrowserAlmanac();

  const storageConfig = options.storageConfig ?? ACTIVE_STORAGE_CONFIG;
  const settingsStore = options.settingsStore ?? new SettingsStore({ config: storageConfig });
  const saveStore = options.saveStore ?? new SaveStore({ config: storageConfig });
  const backupReminder = options.backupReminder ?? new BackupReminderTracker({ config: storageConfig });

  const stageEl = document.createElement('div');
  stageEl.className = 'bw-stage';
  container.appendChild(stageEl);

  const audio = new AudioEngine();
  audio.applySettings(settingsStore.get());

  let disposed = false;
  let readyFlag = false;
  let paused = false;
  let frameCount = 0;
  let rafId: number | null = null;
  let lastFrameTimeMs = performance.now();

  let world: Stage1WorldController | null = null;
  let input: InputManager | null = null;
  let swHandle: SwRegistrationHandle | null = null;
  let gameState: GameState = new GameState(createFreshSaveData(), KITCHEN_SURFACES, performance.now());
  let unsubGameEvents: (() => void) | null = null;

  // Save orchestration state
  let loadStatus: SaveRecoveryStatus = 'fresh';
  let lastSaveOk: boolean | null = null;
  let lastSaveErrorKind: SaveWriteResult['errorKind'] | null = null;
  let dirtySinceLastSave = false;
  let hasCompletedFirstWashAutosave = false;
  let activeWashDirtySec = 0;
  let quietSinceWashSec = 0;
  let saveInFlight: Promise<SaveWriteResult> | null = null;
  let saveQueued = false;
  let backupReminderShownThisSession = false;

  // Live HUD tracking state
  let lastWorldSnap: WorldFrameSnapshot | null = null;
  let activeTarget: TargetSurfaceSnapshot | null = null;
  let stickyWashSurfaceId: string | null = null;
  let stickyWashRemainingSec = 0;
  let floorOvershootSec = 0;
  let spotlessFlashSurface: TargetSurfaceSnapshot | null = null;
  let spotlessFlashRemainingSec = 0;
  let lastSpraying = false;
  let kitchenSpotlessCelebrated = false;
  let aiReplyIdx = 0;
  let hudStatsSyncCooldown = 0;

  // -------------------------------------------------------------------------
  // HUD Callbacks & Creation
  // -------------------------------------------------------------------------
  const hud = new BramblewickHud(
    stageEl,
    {
      onSettingsChange: (next) => {
        settingsStore.update(next);
      },
      onSprayHoldChange: (held) => {
        audio.unlock();
        input?.setUiSprayHeld(held);
      },
      onSprayLockToggle: () => {
        audio.unlock();
        const locked = input?.toggleSprayLock() ?? false;
        hud.setSprayingState(lastSpraying || locked, locked);
      },
      onTeaSwapClick: () => {
        audio.unlock();
        performTeaSwap();
      },
      onPipPingClick: () => {
        audio.unlock();
        triggerPipPingAction();
      },
      onAiCatchphraseClick: () => {
        audio.unlock();
        const variants = PERSONAL_DETAILS.aiCatchphrase.variants;
        const line = variants[aiReplyIdx % variants.length] ?? PERSONAL_DETAILS.aiCatchphrase.primaryLine;
        aiReplyIdx += 1;
        audio.playDialoguePip('maren');
        hud.showDialoguePill('maren', line, 3600);
        world?.triggerBramReaction('laugh');
      },
      onPauseOpenChange: (open) => {
        paused = open;
        input?.setPaused(open);
        if (open) {
          audio.updateSpray(false);
          if (dirtySinceLastSave) {
            void requestAutosave();
          }
        }
      },
      onBackupExport: async () => {
        const snapshot = gameState.toSaveData();
        const res = await exportFarmBackup(snapshot, { channel: APP_CHANNEL });
        if (res.ok) {
          backupReminder.recordBackupCompleted();
          hud.hideStorageFullBanner();
          return {
            ok: true,
            message:
              res.method === 'share_sheet'
                ? 'Farm backup shared safely!'
                : `Farm backup downloaded (${res.filename}).`,
          };
        }
        if (res.method === 'cancelled') {
          return { ok: false, message: 'Backup cancelled — you can back up any time.' };
        }
        return { ok: false, message: res.error ?? 'Could not export backup file.' };
      },
      onBackupParseFile: async (file) => {
        try {
          const text = await file.text();
          const parsed = parseAndValidateBackup(text);
          if (!parsed.ok) {
            return { ok: false, message: parsed.message };
          }
          return {
            ok: true,
            summary: parsed.envelope.summary,
            token: parsed.envelope,
          };
        } catch {
          return { ok: false, message: 'Could not read that backup file.' };
        }
      },
      onBackupConfirmRestore: async (token) => {
        const envelope = token as BackupEnvelope;
        const writeRes = await saveStore.restoreFromBackup(envelope.data);
        if (!writeRes.ok && writeRes.errorKind === 'quota_exceeded') {
          hud.showStorageFullBanner();
        }
        hydrateGameState(envelope.data, false);
        dirtySinceLastSave = false;
        activeWashDirtySec = 0;
        quietSinceWashSec = 0;
        lastSaveOk = writeRes.ok;
        lastSaveErrorKind = writeRes.errorKind ?? null;
        return {
          ok: true,
          message: 'Your farm backup is restored! Comfort and sound settings stayed untouched.',
        };
      },
      onNewGameConfirm: async () => {
        const fresh = createFreshSaveData();
        const writeRes = await saveStore.resetForNewGame(fresh);
        if (!writeRes.ok && writeRes.errorKind === 'quota_exceeded') {
          hud.showStorageFullBanner();
        }
        hydrateGameState(fresh, true);
        dirtySinceLastSave = false;
        activeWashDirtySec = 0;
        quietSinceWashSec = 0;
        lastSaveOk = writeRes.ok;
        lastSaveErrorKind = writeRes.errorKind ?? null;
      },
      onBackupReminderSnooze: () => {
        backupReminder.snoozeReminder(3);
      },
      onUiTap: () => {
        audio.unlock();
        audio.playUiTap();
      },
    },
    { isPreview: IS_PREVIEW },
  );

  hud.applySettings(settingsStore.get());
  hud.setLoadingProgress(0.08, 'Warming up the kettle…');

  // Keep every subsystem synced live when settings change
  const unsubSettings = settingsStore.subscribe((next) => {
    hud.applySettings(next);
    audio.applySettings(next);
    input?.updateSettings(next);
    world?.applySettings({
      frameRatePreference: next.frameRatePreference,
      reducedMotion: next.reducedMotion,
      autoAimSpray: next.autoAimSpray,
    });
  });

  // -------------------------------------------------------------------------
  // Core Event Wiring & Hydration
  // -------------------------------------------------------------------------
  function attachGameStateEvents(state: GameState): void {
    unsubGameEvents?.();
    unsubGameEvents = state.subscribe((ev: GameEvent) => {
      switch (ev.type) {
        case 'surface_spotless': {
          world?.snapSurfaceSpotless(ev.surfaceId, true);
          audio.playSpotlessChord();
          const def = KITCHEN_SURFACE_MAP.get(ev.surfaceId);
          spotlessFlashSurface = {
            surfaceId: ev.surfaceId,
            displayName: def?.displayName ?? world?.getSurfaceDisplayName(ev.surfaceId) ?? ev.surfaceId,
            cleanRatio: 1,
            spotless: true,
          };
          if (stickyWashSurfaceId === ev.surfaceId) {
            stickyWashSurfaceId = null;
            stickyWashRemainingSec = 0;
          }
          spotlessFlashRemainingSec = 1.85;
          hud.updateTargetSurface(spotlessFlashSurface);
          syncHudStatsImmediate();

          const progress = state.getRegionProgress();
          if (progress.allSpotless && !kitchenSpotlessCelebrated) {
            kitchenSpotlessCelebrated = true;
            world?.triggerBramReaction('wave');
            world?.triggerMarenCelebration();
            hud.showKitchenSpotlessCelebration();
          }

          dirtySinceLastSave = true;
          void requestAutosave();
          break;
        }
        case 'tea_swapped': {
          world?.playTeaSwapAnimation();
          world?.setTeaTrayState(false);
          world?.setProperCuppaActive(true);
          audio.playTeaSwap();
          syncHudStatsImmediate();
          dirtySinceLastSave = true;
          void requestAutosave();
          break;
        }
        case 'grime_resisted': {
          audio.playGrimeResist();
          break;
        }
        case 'dialogue_pill': {
          audio.playDialoguePip(ev.speaker);
          const showAiReply =
            ev.speaker === 'bram' && AI_KEYWORD_REGEX.test(ev.text) && !lastSpraying;
          if (ev.speaker === 'bram') {
            world?.triggerBramReaction('talk');
          }
          hud.showDialoguePill(ev.speaker, ev.text, ev.durationMs, { showAiReply });
          break;
        }
        default:
          break;
      }
    });
  }

  function hydrateGameState(save: ReturnType<typeof createFreshSaveData>, isFresh: boolean): void {
    gameState = new GameState(save, KITCHEN_SURFACES, performance.now());
    attachGameStateEvents(gameState);
    if (isFresh && !gameState.hasStoryBeat('kitchen_washer_picked_up')) {
      gameState.pickUpWasher();
    }
    kitchenSpotlessCelebrated = gameState.getRegionProgress().allSpotless;
    world?.applySaveData(gameState.toSaveData());
    hud.setFirstSprayHint(isFresh && gameState.getRegionProgress().overallRatio < 0.01);
    syncHudStatsImmediate();
    updateContextualPrompts();
  }

  // -------------------------------------------------------------------------
  // Serialized Atomic Autosave Queue
  // -------------------------------------------------------------------------
  async function requestAutosave(): Promise<SaveWriteResult | null> {
    if (disposed) return null;
    if (saveInFlight) {
      saveQueued = true;
      return saveInFlight;
    }

    dirtySinceLastSave = false;
    hasCompletedFirstWashAutosave = true;
    activeWashDirtySec = 0;
    quietSinceWashSec = 0;
    hud.setSaveIndicator('saving');

    const snapshot = gameState.toSaveData();
    const run = saveStore.saveGame(snapshot).then((res) => {
      lastSaveOk = res.ok;
      lastSaveErrorKind = res.errorKind ?? null;
      if (res.ok) {
        hud.setSaveIndicator('saved');
        hud.hideStorageFullBanner();
        backupReminder.recordSave();
        maybeShowBackupReminder();
      } else {
        hud.setSaveIndicator('idle');
        if (res.errorKind === 'quota_exceeded') {
          hud.showStorageFullBanner();
        }
      }
      return res;
    });

    saveInFlight = run;
    let result: SaveWriteResult;
    try {
      result = await run;
    } finally {
      saveInFlight = null;
      if (saveQueued && !disposed) {
        saveQueued = false;
        void requestAutosave();
      }
    }
    return result;
  }

  function maybeShowBackupReminder(): void {
    if (backupReminderShownThisSession || paused || disposed) return;
    if (!gameState.canShowAmbientDialogue(performance.now())) return;
    const persisted = saveStore.getPersistenceState();
    if (backupReminder.isReminderDue(persisted)) {
      backupReminderShownThisSession = true;
      hud.showBackupReminderToast(backupReminder.getState().savesSinceBackup);
    }
  }

  async function flushSaveNow(): Promise<SaveWriteResult | null> {
    if (dirtySinceLastSave || saveInFlight || saveQueued) {
      return requestAutosave();
    }
    // Always allow explicit flushSave() to persist latest pose/state if player interacted
    return requestAutosave();
  }

  // -------------------------------------------------------------------------
  // Gameplay Actions (Tea Swap, Pip Ping, POI Interactions)
  // -------------------------------------------------------------------------
  function performTeaSwap(): void {
    gameState.swapTeaCups();
    updateContextualPrompts();
  }

  function triggerPipPingAction(): void {
    const targetId = activeTarget && !activeTarget.spotless ? activeTarget.surfaceId : undefined;
    const pingRes = gameState.requestPipPing(targetId);
    if (!pingRes) return;
    world?.triggerPipPing(pingRes.surfaceId, pingRes.uv);
    audio.playPipPing();
  }

  function handleContextInteract(): void {
    const poi = lastWorldSnap?.nearbyInteraction;
    if (!poi) {
      // Allow E / Gamepad A near tea tray when ready
      if (gameState.getTeaRitual().trayReady) {
        performTeaSwap();
      }
      return;
    }

    if (poi.kind === 'tea_table') {
      performTeaSwap();
      return;
    }

    if (lastSpraying) return;

    if (poi.kind === 'disaster_plaque') {
      audio.playDialoguePip('pip');
      hud.showDialoguePill('pip', PERSONAL_DETAILS.infamousDisaster.kitchenPlaqueNote, 4800);
    } else if (poi.kind === 'bram') {
      if (gameState.getTeaRitual().trayReady) {
        performTeaSwap();
      } else {
        world?.triggerBramReaction('wave');
        const line = gameState.nextFromPool('spotless');
        audio.playDialoguePip(line.speaker);
        hud.showDialoguePill(line.speaker, line.text, 4500, {
          showAiReply: line.speaker === 'bram',
        });
      }
    } else if (poi.kind === 'pip') {
      const ping = gameState.requestPipPing(activeTarget?.surfaceId);
      if (ping) {
        world?.triggerPipPing(ping.surfaceId, ping.uv);
        audio.playPipPing();
      } else {
        const line = gameState.nextFromPool('opening');
        audio.playDialoguePip('pip');
        hud.showDialoguePill('pip', line.speaker === 'pip' ? line.text : 'Standing by with a microfibre cloth.', 4200);
      }
    }
  }

  function syncHudStatsImmediate(): void {
    const progress = gameState.getRegionProgress();
    const resources = gameState.getResources();
    const cuppaBuff = gameState.getActiveBuffs().find((b) => b.kind === 'proper_cuppa');
    hud.updateHudStats({
      kitchenCleanPct: progress.overallRatio * 100,
      spotlessCount: progress.spotlessCount,
      totalSurfaces: progress.totalCount,
      sparkleDew: resources.sparkleDew,
      properCuppaRemainingSec: cuppaBuff ? cuppaBuff.remainingSec : null,
    });
    world?.setProperCuppaActive(Boolean(cuppaBuff && cuppaBuff.remainingSec > 0));
  }

  function updateContextualPrompts(): void {
    const tea = gameState.getTeaRitual();
    const poi = lastWorldSnap?.nearbyInteraction ?? null;
    const nearTea = poi?.kind === 'tea_table' || (poi?.kind === 'bram' && tea.trayReady);
    hud.setTeaPrompt({
      visible: nearTea,
      wrongCupServed: tea.wrongCupServed,
      totalSwaps: tea.totalSwaps,
    });

    // Show Pip's Ping button whenever targeted surface (or any kitchen surface) is >= 85% clean!
    let pingEligible = false;
    if (activeTarget && !activeTarget.spotless && activeTarget.cleanRatio >= WASH_THRESHOLDS.pipPingRatio) {
      pingEligible = true;
    } else {
      const progress = gameState.getRegionProgress();
      for (let i = 0; i < progress.surfaces.length; i += 1) {
        const s = progress.surfaces[i];
        if (!s.spotless && s.cleanRatio >= WASH_THRESHOLDS.pipPingRatio) {
          pingEligible = true;
          break;
        }
      }
    }
    hud.setPipPingVisible(pingEligible);
  }

  // -------------------------------------------------------------------------
  // Main Animation Loop (Zero-Allocation Per Frame)
  // -------------------------------------------------------------------------
  const onFrame = (nowMs: number): void => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.hidden) {
      rafId = null;
      return;
    }

    rafId = window.requestAnimationFrame(onFrame);

    const rawDt = (nowMs - lastFrameTimeMs) / 1000;
    lastFrameTimeMs = nowMs;
    const dt = clamp(Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 1 / 60, 0.0001, 0.05);

    if (!world || !input) return;

    const currentSettings = settingsStore.get();
    const frameInput = input.poll(dt);

    lastSpraying = frameInput.spraying;
    hud.setSprayingState(frameInput.spraying, input.isSprayLockActive());
    hud.updateAimReticle(
      frameInput.directAimActive && !paused,
      frameInput.aimNdcX,
      frameInput.aimNdcY,
      frameInput.penPressure,
    );

    if (!paused) {
      gameState.setSprayingState(frameInput.spraying, nowMs);
      gameState.tick(dt, nowMs);
    }

    const properCuppaActive = gameState.hasBuff('proper_cuppa');
    const buffFanMult =
      (properCuppaActive ? 1.15 : 1) * (gameState.hasBuff('wide_sweep') ? 1.25 : 1);

    const worldSnap = world.update(dt, frameInput, {
      fanWidthScale: buffFanMult,
      properCuppaActive,
      waterJetActive: !paused && frameInput.spraying,
    });
    lastWorldSnap = worldSnap;

    if (!paused) {
      gameState.setPlayerPose(worldSnap.playerPosition, worldSnap.playerYawRad);

      // Process one-frame actions
      if (frameInput.interactPressed) {
        handleContextInteract();
      }
      if (frameInput.pingSpeckPressed) {
        triggerPipPingAction();
      }

      // Live tactile surface washing
      const hit = worldSnap.aimHit;
      if (frameInput.spraying && hit) {
        const def = KITCHEN_SURFACE_MAP.get(hit.surfaceId);
        const tier: SurfaceMaskTier = def?.maskTier ?? 'medium';
        const penScale = frameInput.mode === 'pencil' ? 0.78 + frameInput.penPressure * 0.44 : 1.0;
        const baseRadiusUv = BRUSH_RADIUS_BY_TIER[tier] * penScale;
        const worldRadiusUv = baseRadiusUv * buffFanMult;
        const strength = clamp(dt * 11.5, 0.08, 0.55);

        const stampRes = gameState.stampSurface(
          {
            surfaceId: hit.surfaceId,
            u: hit.u,
            v: hit.v,
            radiusUv: baseRadiusUv,
            strength,
            gadgetId: gameState.getPlayerPose().equippedGadget,
          },
          currentSettings,
          nowMs,
        );

        if (!stampRes.resistedByGrimeType) {
          world.stampSurface(
            hit.surfaceId,
            hit.u,
            hit.v,
            worldRadiusUv,
            strength,
            hit.worldPoint,
            hit.worldNormal,
          );
        }

        if (stampRes.pixelsChanged > 0) {
          dirtySinceLastSave = true;
          quietSinceWashSec = 0;
        }

        // Keep sticky HUD focus on the prop she is actively washing (avoid floor overshoot flicker)
        if (!stampRes.becameSpotless) {
          const isFloorOvershoot =
            hit.surfaceId === 'kitchen:floor_tiles' &&
            stickyWashSurfaceId !== null &&
            stickyWashSurfaceId !== 'kitchen:floor_tiles' &&
            stickyWashRemainingSec > 0;
          if (isFloorOvershoot) {
            floorOvershootSec += dt;
            if (floorOvershootSec >= FLOOR_OVERSHOOT_GRACE_SEC) {
              stickyWashSurfaceId = hit.surfaceId;
              stickyWashRemainingSec = WASH_TARGET_STICKY_SEC;
              floorOvershootSec = 0;
            }
          } else {
            stickyWashSurfaceId = hit.surfaceId;
            stickyWashRemainingSec = WASH_TARGET_STICKY_SEC;
            floorOvershootSec = 0;
          }
        }

        audio.updateSpray(true, stampRes.cleanRatio, hit.material, frameInput.penPressure);
      } else if (frameInput.spraying) {
        floorOvershootSec = 0;
        audio.updateSpray(true, 0.15, 'wood', frameInput.penPressure);
      } else {
        floorOvershootSec = 0;
        audio.updateSpray(false);
        if (stickyWashRemainingSec > 0) {
          stickyWashRemainingSec = Math.max(0, stickyWashRemainingSec - dt);
          if (stickyWashRemainingSec === 0) {
            stickyWashSurfaceId = null;
          }
        }
      }

      // Targeted surface clean-% HUD pill (sticky on active wash surface so floor doesn't hijack between strokes!)
      if (spotlessFlashRemainingSec > 0) {
        spotlessFlashRemainingSec = Math.max(0, spotlessFlashRemainingSec - dt);
        if (spotlessFlashSurface) {
          hud.updateTargetSurface(spotlessFlashSurface);
        }
      } else if (
        stickyWashSurfaceId &&
        stickyWashRemainingSec > 0 &&
        !gameState.isSurfaceSpotless(stickyWashSurfaceId)
      ) {
        const def = KITCHEN_SURFACE_MAP.get(stickyWashSurfaceId);
        activeTarget = {
          surfaceId: stickyWashSurfaceId,
          displayName:
            def?.displayName ?? world.getSurfaceDisplayName(stickyWashSurfaceId) ?? stickyWashSurfaceId,
          cleanRatio: gameState.getSurfaceCleanRatio(stickyWashSurfaceId),
          spotless: false,
        };
        hud.updateTargetSurface(activeTarget);
      } else if (hit) {
        const authoritativeRatio = gameState.getSurfaceCleanRatio(hit.surfaceId);
        const spotless = gameState.isSurfaceSpotless(hit.surfaceId);
        activeTarget = {
          surfaceId: hit.surfaceId,
          displayName: hit.displayName,
          cleanRatio: authoritativeRatio,
          spotless,
        };
        hud.updateTargetSurface(activeTarget);
      } else {
        activeTarget = null;
        hud.updateTargetSurface(null);
      }

      // Periodic mid-wash autosave (2.5 s early safety flush, then every 12 s while washing, or 1.2 s after pausing spray)
      if (dirtySinceLastSave) {
        if (frameInput.spraying) {
          activeWashDirtySec += dt;
          quietSinceWashSec = 0;
          const activeThreshold = hasCompletedFirstWashAutosave
            ? ACTIVE_WASH_AUTOSAVE_SEC
            : FIRST_ACTIVE_WASH_AUTOSAVE_SEC;
          if (activeWashDirtySec >= activeThreshold) {
            void requestAutosave();
          }
        } else {
          quietSinceWashSec += dt;
          if (quietSinceWashSec >= QUIET_WASH_AUTOSAVE_SEC) {
            void requestAutosave();
          }
        }
      }

      // Refresh HUD top stats & contextual buttons at ~6 Hz (zero DOM thrash)
      hudStatsSyncCooldown -= dt;
      if (hudStatsSyncCooldown <= 0) {
        hudStatsSyncCooldown = 0.16;
        syncHudStatsImmediate();
        updateContextualPrompts();
      }
    }

    frameCount += 1;
    if (window.__BRAMBLEWICK__) {
      window.__BRAMBLEWICK__.frameCount = frameCount;
    }
  };

  function ensureLoopRunning(): void {
    if (disposed || rafId !== null) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    lastFrameTimeMs = performance.now();
    rafId = window.requestAnimationFrame(onFrame);
  }

  // -------------------------------------------------------------------------
  // Page Lifecycle: Instant Mid-Wash Flush on visibilitychange / pagehide
  // -------------------------------------------------------------------------
  const handleVisibilityChange = (): void => {
    if (document.hidden) {
      audio.updateSpray(false);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (dirtySinceLastSave) {
        void requestAutosave();
      }
    } else {
      audio.resumeIfNeeded();
      ensureLoopRunning();
    }
  };

  const handlePageHide = (): void => {
    audio.updateSpray(false);
    if (dirtySinceLastSave) {
      void requestAutosave();
    }
  };

  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('pagehide', handlePageHide);

  // -------------------------------------------------------------------------
  // Read-Only Inspection Handle (`window.__bramblewick` & `window.__BRAMBLEWICK__`)
  // -------------------------------------------------------------------------
  const inspectionHandle: BramblewickInspectionHandle = {
    channel: APP_CHANNEL,
    storagePrefix: STORAGE_PREFIX,
    version: APP_VERSION,
    buildId: APP_BUILD_ID,
    standalone,
    almanacEnabled,
    get webglMode(): WebGLMode {
      return world?.getWebGLMode() ?? 'unavailable';
    },
    getStateSnapshot: (): BramblewickStateSnapshot => ({
      ready: readyFlag,
      paused,
      frameCount,
      inputMode: input?.getMode() ?? 'touch',
      spraying: lastSpraying,
      regionProgress: gameState.getRegionProgress(),
      resources: gameState.getResources(),
      teaRitual: gameState.getTeaRitual(),
      activeBuffs: gameState.getActiveBuffs(),
      playerPose: {
        position: gameState.getPlayerPose().position,
        yawRad: gameState.getPlayerPose().yawRad,
      },
      activeTarget,
      nearbyInteraction: lastWorldSnap?.nearbyInteraction ?? null,
      settings: settingsStore.get(),
    }),
    getPerfStats: () => world?.getPerfStats() ?? null,
    getSaveStatus: (): BramblewickSaveStatusSnapshot => ({
      dbName: saveStore.getDatabaseName(),
      storagePrefix: STORAGE_PREFIX,
      loadStatus,
      lastSlotId: saveStore.getLastGoodSlotId(),
      lastGeneration: saveStore.getLastGeneration(),
      lastSaveOk,
      lastSaveErrorKind,
      persistenceState: saveStore.getPersistenceState(),
      savesSinceBackup: backupReminder.getState().savesSinceBackup,
      dirtyPending: dirtySinceLastSave || saveInFlight !== null || saveQueued,
    }),
    getSurfaceIds: () => world?.getSurfaceIds() ?? KITCHEN_SURFACES.map((s) => s.surfaceId),
    getSurfaceCleanRatio: (surfaceId: string) => gameState.getSurfaceCleanRatio(surfaceId),
    getSurfaceScreenPoint: (surfaceId: string) => {
      if (!world) return null;
      const center = world.getSurfaceWorldCenter(surfaceId);
      if (!center) return null;
      return world.projectWorldToScreen(center);
    },
    flushSave: () => flushSaveNow(),
  };

  window.__bramblewick = inspectionHandle;

  // -------------------------------------------------------------------------
  // Async Boot: Save Load -> World Mount -> Shader Pre-Warm -> Live Kitchen!
  // -------------------------------------------------------------------------
  const readyPromise = (async () => {
    // 1. Register offline Service Worker in background (next-launch update flow)
    if (!options.skipServiceWorker) {
      void registerServiceWorker({
        onPrecacheProgress: (p) => {
          if (!readyFlag) {
            hud.setLoadingProgress(0.1 + p.ratio * 0.2, 'Packing the pantry for offline play…');
          }
        },
        onUpdateReady: () => {
          hud.showUpdateAvailableBanner();
        },
      }).then((handle) => {
        if (disposed) {
          handle.dispose();
        } else {
          swHandle = handle;
        }
      });
    }

    // 2. Load 3-slot rolling IndexedDB save (with automatic corruption recovery!)
    hud.setLoadingProgress(0.22, 'Opening your cosy farmhouse…');
    const loadResult = await saveStore.loadLatestSave();
    if (disposed) return;

    loadStatus = loadResult.status;

    const currentSettings = settingsStore.get();

    // 3. Mount handmade 3D Farmhouse Kitchen world
    hud.setLoadingProgress(0.35, 'Setting out the tea mugs…');
    world = options.worldFactory
      ? options.worldFactory(stageEl, currentSettings)
      : mountStage1World(stageEl, {
          surfaceOverrides: KITCHEN_SURFACES,
          initialSettings: {
            frameRatePreference: currentSettings.frameRatePreference,
            reducedMotion: currentSettings.reducedMotion,
            autoAimSpray: currentSettings.autoAimSpray,
          },
        });

    // Hydrate exact saved / recovered / fresh masks onto world BEFORE shader pre-warm
    if (loadResult.status === 'all_slots_corrupt') {
      hydrateGameState(createFreshSaveData(), true);
      hud.showAllSlotsCorruptModal();
    } else if (loadResult.data) {
      hydrateGameState(loadResult.data, false);
      if (loadResult.status === 'recovered_previous_slot') {
        hud.showRecoveryToast(loadResult.recoveredFromSavedAt);
      }
    } else {
      hydrateGameState(createFreshSaveData(), true);
    }

    // 4. Mount unified iPad-first InputManager on the 3D canvas
    input = new InputManager(world.getCanvas(), {
      onFirstUserGesture: () => {
        audio.unlock();
      },
      onModeChange: (mode) => {
        hud.setInputMode(mode);
      },
      onVirtualStickChange: (stick) => {
        hud.updateVirtualStick(stick);
      },
      onPauseToggle: () => {
        hud.setPauseOpen(!hud.isPauseOpen());
      },
      onCanvasTap: () => {
        if (lastWorldSnap?.nearbyInteraction?.kind === 'tea_table' && !lastSpraying) {
          performTeaSwap();
        }
      },
      shouldDirectWashTouchAt: (ndcX: number, ndcY: number): boolean => {
        if (!world) return false;
        const pickable = world as Stage1WorldController & {
          pickWashableAtNdc?: (x: number, y: number) => WashAimHit | null;
        };
        if (typeof pickable.pickWashableAtNdc === 'function') {
          const hit = pickable.pickWashableAtNdc(ndcX, ndcY);
          return Boolean(hit && !gameState.isSurfaceSpotless(hit.surfaceId));
        }
        // Fallback when mock world omits pickWashableAtNdc: upper strip orbits, prop region washes
        return ndcY < 0.35;
      },
    });
    input.updateSettings(currentSettings);
    hud.setInputMode(input.getMode());

    // 5. Pre-warm all shaders during loading progress bar (zero mid-game stutter!)
    await world.preWarm((fraction, label) => {
      if (!disposed) {
        hud.setLoadingProgress(0.4 + fraction * 0.6, label);
      }
    });
    if (disposed) return;

    // Publish backwards-compatible Stage 0 diagnostics bridge alongside window.__bramblewick
    window.__BRAMBLEWICK__ = {
      channel: APP_CHANNEL,
      storagePrefix: STORAGE_PREFIX,
      version: APP_VERSION,
      buildId: APP_BUILD_ID,
      standalone,
      almanacEnabled,
      webgl: world.getWebGLMode(),
      frameCount: 0,
    };

    readyFlag = true;
    hud.setLoadingProgress(1, 'Kitchen ready!');
    hud.hideLoadingScreen();
    ensureLoopRunning();
  })();

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    window.removeEventListener('pagehide', handlePageHide);
    unsubSettings();
    unsubGameEvents?.();
    swHandle?.dispose();
    input?.dispose();
    audio.dispose();
    hud.dispose();
    world?.dispose();
    stageEl.remove();
    if (window.__bramblewick === inspectionHandle) {
      delete window.__bramblewick;
    }
  };

  return {
    ready: readyPromise,
    flushSave: flushSaveNow,
    getInspectionHandle: () => inspectionHandle,
    dispose,
  };
}
