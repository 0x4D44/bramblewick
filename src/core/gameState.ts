import {
  KITCHEN_BANTER_POOLS,
  KITCHEN_SURFACES,
  SURFACE_SPOTLESS_OVERRIDES,
  type DialogueLine,
  type KitchenBanterPoolKey,
} from '../data/kitchen';
import {
  DIRTY_PIXEL_THRESHOLD,
  computeCleanRatio,
  decodeHalfWashedMask,
  encodeHalfWashedMask,
  findDirtiestUv,
} from './maskCodec';
import { createFreshSaveData } from './migrations';
import {
  DEFAULT_PLAYER_SETTINGS,
  SURFACE_MASK_DIMENSIONS,
  WASH_THRESHOLDS,
  type ActiveBuff,
  type GadgetId,
  type GameEvent,
  type GrimeType,
  type HalfWashedMaskSnapshot,
  type PlayerSettings,
  type SaveData,
  type StoryBeatId,
  type Vec3Tuple,
  type WashBrushStamp,
  type WashStampResult,
  type WashableSurfaceDefinition,
} from './types';

export const AMBIENT_WASH_QUIET_MS = 2500;
export const PROPER_CUPPA_DURATION_SEC = 240;
export const SURFACES_PER_FRESH_TEA_TRAY = 3;

export interface SurfaceProgressSummary {
  readonly surfaceId: string;
  readonly displayName: string;
  readonly cleanRatio: number;
  readonly spotless: boolean;
  readonly maskWidth: 32 | 64 | 128;
  readonly maskHeight: 32 | 64 | 128;
}

export interface RegionProgressSummary {
  readonly overallRatio: number;
  readonly spotlessCount: number;
  readonly totalCount: number;
  readonly allSpotless: boolean;
  readonly surfaces: readonly SurfaceProgressSummary[];
}

export interface PipPingResult {
  readonly surfaceId: string;
  readonly uv: { readonly u: number; readonly v: number };
  readonly cleanRatio: number;
  readonly line: DialogueLine;
}

export interface TeaSwapResult {
  readonly ok: boolean;
  readonly buff: ActiveBuff;
  readonly totalSwaps: number;
  readonly line: DialogueLine;
}

export type GameEventListener = (event: GameEvent) => void;

interface SurfaceRuntime {
  readonly def: WashableSurfaceDefinition;
  readonly width: 32 | 64 | 128;
  readonly height: 32 | 64 | 128;
  bytes: Uint8Array;
  cleanRatio: number;
  spotless: boolean;
}

function isGadgetEffectiveAgainstGrime(gadgetId: GadgetId, grimeType: GrimeType): boolean {
  if (grimeType === 'roast_grime') return true;
  if (gadgetId === 'prism_sprayer') return true;
  if (grimeType === 'sticky_glaze') return gadgetId === 'suds_cannon';
  if (grimeType === 'baked_crust') return gadgetId === 'pressure_lance';
  if (grimeType === 'taffy_vine') return gadgetId === 'steam_wand';
  if (grimeType === 'royal_crust') return gadgetId === 'gale_bellows' || gadgetId === 'pressure_lance';
  return false;
}

/**
 * Deterministic headless core simulation for Bramblewick.
 * Drives surface wash masks, Sparkle Snap, Pip's Ping, Tea-Cup Swap ritual,
 * Proper Cuppa buff, non-interrupting banter pools, and exact half-washed save snapshots.
 */
export class GameState {
  private readonly surfaceMap = new Map<string, SurfaceRuntime>();
  private readonly listeners = new Set<GameEventListener>();
  private readonly poolCursor = new Map<KitchenBanterPoolKey, number>();
  private readonly queuedBanter: DialogueLine[] = [];

  private baseSave: SaveData;
  private totalPlaySeconds: number;
  private playerRegionId: SaveData['player']['regionId'];
  private playerPosition: Vec3Tuple;
  private playerYawRad: number;
  private equippedGadget: GadgetId;

  private sparkleDew: number;
  private brassCogs: number;
  private goldenKettleCharms: number;

  private activeBuffs: ActiveBuff[];
  private teaRitual: {
    trayReady: boolean;
    wrongCupServed: boolean;
    totalSwaps: number;
    surfacesSinceLastTea: number;
  };
  private readonly storyBeats: Set<StoryBeatId>;

  private isSpraying = false;
  private lastSprayMs = -Infinity;
  private clockMs: number;

  constructor(
    initialSave: SaveData = createFreshSaveData(),
    surfaces: readonly WashableSurfaceDefinition[] = KITCHEN_SURFACES,
    nowMs = 0,
  ) {
    this.baseSave = initialSave;
    this.clockMs = nowMs;
    this.totalPlaySeconds = initialSave.totalPlaySeconds;
    this.playerRegionId = initialSave.player.regionId;
    this.playerPosition = { ...initialSave.player.position };
    this.playerYawRad = initialSave.player.yawRad;
    this.equippedGadget = initialSave.player.equippedGadget;

    this.sparkleDew = initialSave.resources.sparkleDew;
    this.brassCogs = initialSave.resources.brassCogs;
    this.goldenKettleCharms = initialSave.resources.goldenKettleCharms;

    this.activeBuffs = initialSave.activeBuffs.map((b) => ({ ...b }));
    this.teaRitual = { ...initialSave.teaRitual };
    this.storyBeats = new Set(initialSave.storyBeats);

    const cleanedSet = new Set(initialSave.cleanedSurfaceIds);
    const halfMap = new Map<string, HalfWashedMaskSnapshot>(
      initialSave.halfWashedMasks.map((m) => [m.surfaceId, m]),
    );

    for (const def of surfaces) {
      const dim = SURFACE_MASK_DIMENSIONS[def.maskTier];
      const pixelCount = dim * dim;
      let bytes: Uint8Array;
      let spotless = false;

      if (cleanedSet.has(def.surfaceId)) {
        bytes = new Uint8Array(pixelCount); // all 0 (clean)
        spotless = true;
      } else {
        const snapshot = halfMap.get(def.surfaceId);
        if (snapshot && snapshot.width === dim && snapshot.height === dim) {
          bytes = decodeHalfWashedMask(snapshot);
        } else {
          bytes = new Uint8Array(pixelCount).fill(255); // all 255 (full grime)
        }
      }

      const cleanRatio = spotless ? 1 : computeCleanRatio(bytes);
      this.surfaceMap.set(def.surfaceId, {
        def,
        width: dim,
        height: dim,
        bytes,
        cleanRatio,
        spotless,
      });
    }
  }

  subscribe(listener: GameEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: GameEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  getClockMs(): number {
    return this.clockMs;
  }

  getResources(): { sparkleDew: number; brassCogs: number; goldenKettleCharms: number } {
    return {
      sparkleDew: this.sparkleDew,
      brassCogs: this.brassCogs,
      goldenKettleCharms: this.goldenKettleCharms,
    };
  }

  getTeaRitual(): Readonly<SaveData['teaRitual']> {
    return { ...this.teaRitual };
  }

  getActiveBuffs(): readonly ActiveBuff[] {
    return this.activeBuffs.map((b) => ({ ...b }));
  }

  hasBuff(kind: ActiveBuff['kind']): boolean {
    return this.activeBuffs.some((b) => b.kind === kind && b.remainingSec > 0);
  }

  getPlayerPose(): { regionId: SaveData['player']['regionId']; position: Vec3Tuple; yawRad: number; equippedGadget: GadgetId } {
    return {
      regionId: this.playerRegionId,
      position: { ...this.playerPosition },
      yawRad: this.playerYawRad,
      equippedGadget: this.equippedGadget,
    };
  }

  setPlayerPose(position: Vec3Tuple, yawRad: number): void {
    this.playerPosition = { ...position };
    this.playerYawRad = yawRad;
  }

  equipGadget(gadgetId: GadgetId): void {
    this.equippedGadget = gadgetId;
  }

  hasStoryBeat(beatId: StoryBeatId): boolean {
    return this.storyBeats.has(beatId);
  }

  private unlockStoryBeat(beatId: StoryBeatId): boolean {
    if (this.storyBeats.has(beatId)) return false;
    this.storyBeats.add(beatId);
    this.emit({ type: 'story_beat', beatId });
    return true;
  }

  pickUpWasher(): void {
    if (this.unlockStoryBeat('kitchen_washer_picked_up')) {
      this.enqueueAmbientLine(this.nextFromPool('opening'));
    }
  }

  /**
   * Marks whether Maren is actively holding spray.
   * Enforces the hard rule: Bram & Pip NEVER interrupt active washing!
   */
  setSprayingState(active: boolean, nowMs: number = this.clockMs): void {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.isSpraying = active;
    if (active) {
      this.lastSprayMs = this.clockMs;
    }
  }

  canShowAmbientDialogue(nowMs: number = this.clockMs): boolean {
    if (this.isSpraying) return false;
    return nowMs - this.lastSprayMs >= AMBIENT_WASH_QUIET_MS;
  }

  getSpotlessThreshold(settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS): number {
    let threshold: number = settings.washAssist
      ? WASH_THRESHOLDS.assistSpotlessRatio
      : WASH_THRESHOLDS.normalSpotlessRatio;
    if (this.hasBuff('spotless_snap')) {
      threshold = Math.max(0.8, threshold - 0.05);
    }
    return threshold;
  }

  getSurfaceDefinition(surfaceId: string): WashableSurfaceDefinition | undefined {
    return this.surfaceMap.get(surfaceId)?.def;
  }

  /** Returns a copy of the surface's raw grime bytes (0 = clean, 255 = full grime). */
  getSurfaceMaskBytes(surfaceId: string): Uint8Array | null {
    const rt = this.surfaceMap.get(surfaceId);
    return rt ? new Uint8Array(rt.bytes) : null;
  }

  getSurfaceCleanRatio(surfaceId: string): number {
    return this.surfaceMap.get(surfaceId)?.cleanRatio ?? 0;
  }

  isSurfaceSpotless(surfaceId: string): boolean {
    return this.surfaceMap.get(surfaceId)?.spotless ?? false;
  }

  getRegionProgress(): RegionProgressSummary {
    let weightedClean = 0;
    let totalWeight = 0;
    let spotlessCount = 0;
    const surfaces: SurfaceProgressSummary[] = [];

    for (const rt of this.surfaceMap.values()) {
      const weight = rt.def.weight ?? 1;
      totalWeight += weight;
      weightedClean += rt.cleanRatio * weight;
      if (rt.spotless) spotlessCount++;
      surfaces.push({
        surfaceId: rt.def.surfaceId,
        displayName: rt.def.displayName,
        cleanRatio: rt.cleanRatio,
        spotless: rt.spotless,
        maskWidth: rt.width,
        maskHeight: rt.height,
      });
    }

    const totalCount = surfaces.length;
    return {
      overallRatio: totalWeight > 0 ? weightedClean / totalWeight : 1,
      spotlessCount,
      totalCount,
      allSpotless: totalCount > 0 && spotlessCount === totalCount,
      surfaces,
    };
  }

  /**
   * Stamps a circular soft-edged wash brush in UV space onto a washable surface.
   * Automatically snaps the surface spotless when crossing 96% (or 90% with Wash Assist).
   */
  stampSurface(
    stamp: WashBrushStamp,
    settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS,
    nowMs: number = this.clockMs,
  ): WashStampResult {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.lastSprayMs = this.clockMs;

    const rt = this.surfaceMap.get(stamp.surfaceId);
    if (!rt) {
      return {
        surfaceId: stamp.surfaceId,
        previousRatio: 0,
        cleanRatio: 0,
        pixelsChanged: 0,
        becameSpotless: false,
      };
    }

    if (rt.spotless) {
      return {
        surfaceId: stamp.surfaceId,
        previousRatio: 1,
        cleanRatio: 1,
        pixelsChanged: 0,
        becameSpotless: false,
      };
    }

    if (!isGadgetEffectiveAgainstGrime(stamp.gadgetId, rt.def.grimeType)) {
      this.emit({
        type: 'grime_resisted',
        surfaceId: rt.def.surfaceId,
        grimeType: rt.def.grimeType,
      });
      return {
        surfaceId: rt.def.surfaceId,
        previousRatio: rt.cleanRatio,
        cleanRatio: rt.cleanRatio,
        pixelsChanged: 0,
        becameSpotless: false,
        resistedByGrimeType: rt.def.grimeType,
      };
    }

    const previousRatio = rt.cleanRatio;
    const radiusMultiplier =
      (this.hasBuff('proper_cuppa') ? 1.15 : 1) * (this.hasBuff('wide_sweep') ? 1.25 : 1);
    const effectiveRadiusUv = Math.max(0.01, Math.min(0.5, stamp.radiusUv * radiusMultiplier));
    const effectiveStrength = Math.max(0.05, Math.min(1, stamp.strength));

    const cx = stamp.u * rt.width;
    const cy = stamp.v * rt.height;
    const rx = effectiveRadiusUv * rt.width;
    const ry = effectiveRadiusUv * rt.height;
    const rSq = Math.max(1, rx * ry);

    const minX = Math.max(0, Math.floor(cx - rx));
    const maxX = Math.min(rt.width - 1, Math.ceil(cx + rx));
    const minY = Math.max(0, Math.floor(cy - ry));
    const maxY = Math.min(rt.height - 1, Math.ceil(cy + ry));

    let pixelsChanged = 0;
    for (let y = minY; y <= maxY; y++) {
      const dy = y + 0.5 - cy;
      const rowOffset = y * rt.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x + 0.5 - cx;
        const distSq = dx * dx + dy * dy;
        if (distSq > rSq) continue;

        const idx = rowOffset + x;
        const cur = rt.bytes[idx];
        if (cur === 0) continue;

        // Smooth circular falloff with solid clean core; snap pixels <= DIRTY_PIXEL_THRESHOLD (42)
        // straight to 0 so no faint invisible ghost grime can ever stall cleanRatio below 96%.
        const norm = Math.sqrt(distSq / rSq);
        const falloff = norm < 0.55 ? 1 : Math.max(0, 1 - (norm - 0.55) / 0.45);
        const delta = Math.max(1, Math.round(255 * effectiveStrength * falloff));
        const rawNext = cur > delta ? cur - delta : 0;
        const next = rawNext <= DIRTY_PIXEL_THRESHOLD ? 0 : rawNext;
        if (next !== cur) {
          rt.bytes[idx] = next;
          pixelsChanged++;
        }
      }
    }

    return this.finalizeSurfaceUpdate(rt, previousRatio, pixelsChanged, settings);
  }

  /**
   * Synchronizes raw grime mask bytes painted externally (e.g. by `world-art`'s
   * GPU material painter) back into GameState so thresholds, rewards, and
   * half-washed IndexedDB snapshots stay 100% authoritative.
   */
  importSurfaceMaskBytes(
    surfaceId: string,
    bytes: Uint8Array,
    settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS,
    nowMs: number = this.clockMs,
  ): WashStampResult {
    this.clockMs = Math.max(this.clockMs, nowMs);
    this.lastSprayMs = this.clockMs;

    const rt = this.surfaceMap.get(surfaceId);
    if (!rt || rt.spotless) {
      return {
        surfaceId,
        previousRatio: rt?.cleanRatio ?? 0,
        cleanRatio: rt?.cleanRatio ?? 0,
        pixelsChanged: 0,
        becameSpotless: false,
      };
    }

    if (bytes.length !== rt.bytes.length) {
      throw new Error(
        `Mask length mismatch for ${surfaceId}: expected ${rt.bytes.length}, got ${bytes.length}`,
      );
    }

    const previousRatio = rt.cleanRatio;
    let pixelsChanged = 0;
    for (let i = 0; i < bytes.length; i++) {
      if (rt.bytes[i] !== bytes[i]) {
        rt.bytes[i] = bytes[i];
        pixelsChanged++;
      }
    }

    return this.finalizeSurfaceUpdate(rt, previousRatio, pixelsChanged, settings);
  }

  private finalizeSurfaceUpdate(
    rt: SurfaceRuntime,
    previousRatio: number,
    pixelsChanged: number,
    settings: PlayerSettings,
  ): WashStampResult {
    rt.cleanRatio = computeCleanRatio(rt.bytes);

    if (pixelsChanged > 0) {
      this.emit({
        type: 'surface_progress',
        surfaceId: rt.def.surfaceId,
        cleanRatio: rt.cleanRatio,
      });
    }

    const threshold = this.getSpotlessThreshold(settings);
    if (rt.cleanRatio >= threshold) {
      this.snapSurfaceSpotless(rt.def.surfaceId);
      return {
        surfaceId: rt.def.surfaceId,
        previousRatio,
        cleanRatio: 1,
        pixelsChanged,
        becameSpotless: true,
      };
    }

    return {
      surfaceId: rt.def.surfaceId,
      previousRatio,
      cleanRatio: rt.cleanRatio,
      pixelsChanged,
      becameSpotless: false,
    };
  }

  /**
   * Immediately snaps a surface to 100% spotless, awards rewards, advances
   * story beats, refreshes Bram's tea tray cadence, and queues warm banter.
   */
  snapSurfaceSpotless(surfaceId: string): boolean {
    const rt = this.surfaceMap.get(surfaceId);
    if (!rt || rt.spotless) return false;

    rt.bytes.fill(0);
    rt.cleanRatio = 1;
    rt.spotless = true;

    this.sparkleDew += rt.def.dewReward;
    this.brassCogs += rt.def.cogReward;

    this.teaRitual.surfacesSinceLastTea += 1;
    if (!this.teaRitual.trayReady && this.teaRitual.surfacesSinceLastTea >= SURFACES_PER_FRESH_TEA_TRAY) {
      this.teaRitual.trayReady = true;
      this.teaRitual.wrongCupServed = !this.baseSave.endingCompleted;
    }

    this.emit({
      type: 'surface_spotless',
      surfaceId: rt.def.surfaceId,
      dewReward: rt.def.dewReward,
      cogReward: rt.def.cogReward,
    });

    if (this.unlockStoryBeat('kitchen_first_spotless')) {
      this.unlockStoryBeat('bram_and_pip_introduced');
      this.enqueueAmbientLine(this.nextFromPool('opening'));
    } else if (rt.def.surfaceId === 'kitchen:tea_table') {
      this.unlockStoryBeat('first_tea_swap_offered');
      this.enqueueAmbientLine(this.nextFromPool('spotless'));
    } else {
      const progress = this.getRegionProgress();
      if (progress.allSpotless) {
        this.enqueueAmbientLine(this.nextFromPool('kitchenAllClean'));
      } else {
        const overridePool = SURFACE_SPOTLESS_OVERRIDES[rt.def.surfaceId] ?? 'spotless';
        this.enqueueAmbientLine(this.nextFromPool(overridePool));
      }
    }

    return true;
  }

  /**
   * Pip's Ping: highlights the dirtiest remaining patch on a surface that is
   * >= 85% clean (zero pixel-hunting!).
   */
  requestPipPing(targetSurfaceId?: string): PipPingResult | null {
    let chosen: SurfaceRuntime | null = null;

    if (targetSurfaceId) {
      const candidate = this.surfaceMap.get(targetSurfaceId);
      if (candidate && !candidate.spotless && candidate.cleanRatio >= WASH_THRESHOLDS.pipPingRatio) {
        chosen = candidate;
      }
    }

    if (!chosen) {
      for (const rt of this.surfaceMap.values()) {
        if (rt.spotless || rt.cleanRatio < WASH_THRESHOLDS.pipPingRatio) continue;
        if (!chosen || rt.cleanRatio > chosen.cleanRatio) {
          chosen = rt;
        }
      }
    }

    if (!chosen) {
      this.emit({ type: 'pip_ping_requested', surfaceId: null });
      return null;
    }

    const uv = findDirtiestUv(chosen.bytes, chosen.width, chosen.height) ?? { u: 0.5, v: 0.5 };
    const line = this.nextFromPool('pipPing');

    this.emit({ type: 'pip_ping_requested', surfaceId: chosen.def.surfaceId });
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }

    return {
      surfaceId: chosen.def.surfaceId,
      uv,
      cleanRatio: chosen.cleanRatio,
      line,
    };
  }

  /**
   * Swaps Her Cup and His Cup at the Kitchen Tea Table (or shares a post-ending
   * Cheers clink!), granting the Proper Cuppa buff (+15% wash fan width, stacks
   * cleanly alongside any Terrible Meal buff!).
   */
  swapTeaCups(): TeaSwapResult {
    this.unlockStoryBeat('first_tea_swap_offered');
    this.teaRitual.totalSwaps += 1;
    this.teaRitual.wrongCupServed = false;
    this.teaRitual.trayReady = false;
    this.teaRitual.surfacesSinceLastTea = 0;

    const buff: ActiveBuff = {
      kind: 'proper_cuppa',
      label: 'Proper Cuppa (+15% Spray Fan)',
      remainingSec: PROPER_CUPPA_DURATION_SEC,
      durationSec: PROPER_CUPPA_DURATION_SEC,
    };

    // Replace existing Proper Cuppa while preserving any active Terrible Meal buff
    this.activeBuffs = [
      ...this.activeBuffs.filter((b) => b.kind !== 'proper_cuppa'),
      buff,
    ];

    const line = this.nextFromPool('teaSwap');
    this.emit({ type: 'tea_swapped', totalSwaps: this.teaRitual.totalSwaps });
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }

    return {
      ok: true,
      buff,
      totalSwaps: this.teaRitual.totalSwaps,
      line,
    };
  }

  /**
   * Drinking from His Cup without swapping carries zero penalty or guilt!
   */
  drinkTeaWithoutSwapping(): DialogueLine {
    this.teaRitual.trayReady = false;
    this.teaRitual.surfacesSinceLastTea = 0;
    const line = this.nextFromPool('teaNoSwap');
    if (!this.isSpraying) {
      this.emitDialogueLine(line);
    }
    return line;
  }

  /**
   * Advances simulation timers, drains active buffs, and releases any queued
   * ambient dialogue ONLY once washing has been quiet for >= 2.5 s.
   */
  tick(dtSec: number, nowMs?: number): void {
    if (!Number.isFinite(dtSec) || dtSec < 0) return;
    this.clockMs = nowMs !== undefined ? Math.max(this.clockMs, nowMs) : this.clockMs + dtSec * 1000;
    this.totalPlaySeconds += dtSec;

    if (this.activeBuffs.length > 0) {
      const nextBuffs: ActiveBuff[] = [];
      for (const buff of this.activeBuffs) {
        const remaining = buff.remainingSec - dtSec;
        if (remaining > 0) {
          nextBuffs.push({ ...buff, remainingSec: remaining });
        }
      }
      this.activeBuffs = nextBuffs;
    }

    if (this.queuedBanter.length > 0 && this.canShowAmbientDialogue(this.clockMs)) {
      const nextLine = this.queuedBanter.shift();
      if (nextLine) {
        this.emitDialogueLine(nextLine);
      }
    }
  }

  /**
   * Returns the next line from a banter pool without repeating until every
   * line in that pool has been shown.
   */
  nextFromPool(poolKey: KitchenBanterPoolKey): DialogueLine {
    const pool = KITCHEN_BANTER_POOLS[poolKey];
    const cursor = this.poolCursor.get(poolKey) ?? 0;
    const line = pool[cursor % pool.length];
    this.poolCursor.set(poolKey, cursor + 1);
    return line;
  }

  private enqueueAmbientLine(line: DialogueLine): void {
    if (this.canShowAmbientDialogue(this.clockMs)) {
      this.emitDialogueLine(line);
    } else {
      // Keep queue crisp (max 1 pending warm remark) so lines never pile up
      this.queuedBanter.length = 0;
      this.queuedBanter.push(line);
    }
  }

  private emitDialogueLine(line: DialogueLine): void {
    this.emit({
      type: 'dialogue_pill',
      speaker: line.speaker,
      text: line.text,
      durationMs: 4500,
    });
  }

  /**
   * Produces a complete, canonical SaveData snapshot including compact RLE
   * masks for EVERY currently half-washed surface (omitting untouched & spotless).
   */
  toSaveData(nowIso: string = new Date().toISOString()): SaveData {
    const cleanedSurfaceIds: string[] = [];
    const halfWashedMasks: HalfWashedMaskSnapshot[] = [];

    for (const rt of this.surfaceMap.values()) {
      if (rt.spotless) {
        cleanedSurfaceIds.push(rt.def.surfaceId);
      } else if (rt.cleanRatio > 0) {
        halfWashedMasks.push(
          encodeHalfWashedMask(rt.def.surfaceId, rt.width, rt.height, rt.bytes),
        );
      }
    }

    // Preserve any cleaned/half-washed records belonging to regions not currently mounted
    for (const oldId of this.baseSave.cleanedSurfaceIds) {
      if (!this.surfaceMap.has(oldId) && !cleanedSurfaceIds.includes(oldId)) {
        cleanedSurfaceIds.push(oldId);
      }
    }
    for (const oldMask of this.baseSave.halfWashedMasks) {
      if (!this.surfaceMap.has(oldMask.surfaceId)) {
        halfWashedMasks.push(oldMask);
      }
    }

    cleanedSurfaceIds.sort();
    halfWashedMasks.sort((a, b) => a.surfaceId.localeCompare(b.surfaceId));

    return {
      ...this.baseSave,
      updatedAt: nowIso,
      totalPlaySeconds: Number(this.totalPlaySeconds.toFixed(2)),
      player: {
        regionId: this.playerRegionId,
        position: { ...this.playerPosition },
        yawRad: this.playerYawRad,
        equippedGadget: this.equippedGadget,
      },
      resources: {
        sparkleDew: this.sparkleDew,
        brassCogs: this.brassCogs,
        goldenKettleCharms: this.goldenKettleCharms,
      },
      cleanedSurfaceIds,
      halfWashedMasks,
      activeBuffs: this.activeBuffs.map((b) => ({
        ...b,
        remainingSec: Number(b.remainingSec.toFixed(2)),
      })),
      teaRitual: { ...this.teaRitual },
      storyBeats: Array.from(this.storyBeats),
    };
  }
}
