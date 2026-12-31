import * as THREE from 'three';
import type { FrameRatePreference } from '../core/types';

export type WebGLMode = 'webgl2' | 'webgl1' | 'unavailable';

export interface RendererPerfStats {
  readonly fps: number;
  readonly frameTimeMs: number;
  readonly dpr: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly programs: number;
  readonly webglMode: WebGLMode;
  readonly frameRatePreference: FrameRatePreference;
}

export interface BramblewickRendererOptions {
  readonly frameRatePreference?: FrameRatePreference;
  readonly initialDprCap?: number;
  readonly minDpr?: number;
  readonly maxDpr?: number;
  readonly onContextLost?: () => void;
  readonly onContextRestored?: () => void;
}

export interface KitchenLightingRig {
  readonly group: THREE.Group;
  readonly sun: THREE.DirectionalLight;
  readonly hemisphere: THREE.HemisphereLight;
  readonly windowFill: THREE.DirectionalLight;
  readonly hearthGlow: THREE.PointLight;
  /** Snaps shadow frustum to texel increments around focus point to avoid shadow shimmer. */
  focusShadowsOn(worldX: number, worldZ: number): void;
  dispose(): void;
}

const COSY_60_STEP_MS = 1000 / 60;
const ROLLING_WINDOW = 30;
const SHADOW_MAP_SIZE = 1024;
const SHADOW_EXTENT = 8.5;

/**
 * iPad Pro WebGL2-tuned Three.js renderer with:
 * - Warm golden-hour ACESFilmic tone mapping + soft shadows
 * - Rolling 30-frame adaptive DPR governor (1.15 .. 1.75 / 2.0)
 * - Smooth (auto_120) vs Cool & Cosy (cosy_60) frame pacing
 * - Landscape (1194x834) & portrait (834x1194) responsive resize + FOV compensation
 * - Startup shader pre-warm and WebGL context-lost/restored resilience
 */
export class BramblewickRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer | null;
  readonly webglMode: WebGLMode;

  private readonly container: HTMLElement;
  private readonly minDpr: number;
  private readonly maxDpr: number;
  private currentDpr: number;
  private frameRatePreference: FrameRatePreference;

  private width = 1;
  private height = 1;
  private disposed = false;
  private contextLost = false;

  // Rolling frame-time governor state (zero per-frame allocations)
  private readonly frameSamples = new Float32Array(ROLLING_WINDOW);
  private sampleIndex = 0;
  private sampleCount = 0;
  private emaFrameMs = 16.6;
  private slowAccumSec = 0;
  private fastAccumSec = 0;
  private lastRenderTimestampMs = -Infinity;
  private lastDrawCalls = 0;
  private lastTriangles = 0;

  private readonly handleContextLost: (e: Event) => void;
  private readonly handleContextRestored: () => void;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly onWindowResize: () => void;
  private resizeListeners: Array<(w: number, h: number) => void> = [];

  constructor(container: HTMLElement, options: BramblewickRendererOptions = {}) {
    this.container = container;
    this.frameRatePreference = options.frameRatePreference ?? 'auto_120';

    const deviceDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.minDpr = options.minDpr ?? 1.0;
    this.maxDpr = Math.min(options.maxDpr ?? 2.0, Math.max(1.0, deviceDpr));
    const initialCap = options.initialDprCap ?? 1.75;
    this.currentDpr = clamp(Math.min(deviceDpr, initialCap), this.minDpr, this.maxDpr);

    const canvas = document.createElement('canvas');
    canvas.className = 'bw-canvas';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.style.setProperty('-webkit-user-select', 'none');
    canvas.style.setProperty('-webkit-touch-callout', 'none');
    canvas.setAttribute('aria-label', 'Bramblewick handmade kitchen diorama');
    this.canvas = canvas;
    container.appendChild(canvas);

    let renderer: THREE.WebGLRenderer | null = null;
    let mode: WebGLMode = 'unavailable';

    try {
      const attrs: WebGLContextAttributes = {
        antialias: true,
        alpha: false,
        depth: true,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      };
      const gl2 = canvas.getContext('webgl2', attrs);
      if (gl2) {
        renderer = new THREE.WebGLRenderer({ canvas, context: gl2, antialias: true });
        mode = 'webgl2';
      } else {
        const gl1 = canvas.getContext('webgl', attrs);
        if (gl1) {
          renderer = new THREE.WebGLRenderer({ canvas, context: gl1, antialias: true });
          mode = 'webgl1';
        }
      }
    } catch {
      renderer = null;
      mode = 'unavailable';
    }

    this.renderer = renderer;
    this.webglMode = mode;

    if (this.renderer) {
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.07;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.info.autoReset = false;
    }

    this.handleContextLost = (event: Event) => {
      event.preventDefault();
      this.contextLost = true;
      options.onContextLost?.();
    };
    this.handleContextRestored = () => {
      this.contextLost = false;
      options.onContextRestored?.();
    };

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.onWindowResize = () => {
      const w = this.container.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1194);
      const h = this.container.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 834);
      this.resize(w, h);
    };

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onWindowResize());
      this.resizeObserver.observe(container);
    } else {
      this.resizeObserver = null;
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.onWindowResize);
    }

    this.onWindowResize();
  }

  onResize(listener: (width: number, height: number) => void): () => void {
    this.resizeListeners.push(listener);
    listener(this.width, this.height);
    return () => {
      this.resizeListeners = this.resizeListeners.filter((fn) => fn !== listener);
    };
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    this.width = safeW;
    this.height = safeH;

    if (this.renderer && !this.disposed) {
      this.renderer.setPixelRatio(this.currentDpr);
      this.renderer.setSize(safeW, safeH, false);
    }

    for (let i = 0; i < this.resizeListeners.length; i += 1) {
      this.resizeListeners[i](safeW, safeH);
    }
  }

  /**
   * Applies responsive camera FOV so both landscape iPad (1194x834) and
   * portrait iPad (834x1194) frame the kitchen comfortably without crowding.
   */
  applyResponsiveCamera(camera: THREE.PerspectiveCamera, baseLandscapeFov = 44): void {
    const aspect = this.width / Math.max(1, this.height);
    camera.aspect = aspect;
    if (aspect < 1.0) {
      // Portrait orientation: gently widen vertical FOV so horizontal scene width stays cosy & readable.
      const portraitBoost = clamp((1.0 - aspect) * 26, 0, 14);
      camera.fov = baseLandscapeFov + portraitBoost;
    } else {
      camera.fov = baseLandscapeFov;
    }
    camera.updateProjectionMatrix();
  }

  setFrameRatePreference(pref: FrameRatePreference): void {
    this.frameRatePreference = pref;
    this.slowAccumSec = 0;
    this.fastAccumSec = 0;
  }

  getFrameRatePreference(): FrameRatePreference {
    return this.frameRatePreference;
  }

  /**
   * Pre-compiles every shader program in the scene during splash/loading so
   * the very first spray stroke has zero shader compilation hitch on Safari.
   */
  preWarmShaders(scene: THREE.Scene, camera: THREE.Camera): void {
    if (!this.renderer || this.contextLost || this.disposed) return;
    this.renderer.compile(scene, camera);
    this.renderer.info.reset();
    this.renderer.render(scene, camera);
    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;
  }

  /**
   * Returns true if a frame was rendered, false if skipped by cosy_60 pacing or context loss.
   */
  renderFrame(scene: THREE.Scene, camera: THREE.Camera, dtSec: number, nowMs: number): boolean {
    if (!this.renderer || this.contextLost || this.disposed) {
      return false;
    }

    if (this.frameRatePreference === 'cosy_60') {
      const elapsed = nowMs - this.lastRenderTimestampMs;
      // Allow a 1.5 ms grace margin so 60 Hz RAF jitter never drops to 30 fps.
      if (elapsed < COSY_60_STEP_MS - 1.5) {
        return false;
      }
    }

    this.lastRenderTimestampMs = nowMs;

    this.renderer.info.reset();
    this.renderer.render(scene, camera);
    this.lastDrawCalls = this.renderer.info.render.calls;
    this.lastTriangles = this.renderer.info.render.triangles;

    this.recordFrameTiming(dtSec);
    return true;
  }

  private recordFrameTiming(dtSec: number): void {
    const frameMs = clamp(dtSec * 1000, 2, 120);
    this.frameSamples[this.sampleIndex] = frameMs;
    this.sampleIndex = (this.sampleIndex + 1) % ROLLING_WINDOW;
    if (this.sampleCount < ROLLING_WINDOW) {
      this.sampleCount += 1;
    }
    this.emaFrameMs = this.emaFrameMs * 0.9 + frameMs * 0.1;

    // Adaptive DPR governor (only adjust once rolling window is warm)
    if (this.sampleCount < ROLLING_WINDOW || !this.renderer) return;

    let sum = 0;
    for (let i = 0; i < ROLLING_WINDOW; i += 1) {
      sum += this.frameSamples[i];
    }
    const avgMs = sum / ROLLING_WINDOW;

    // Budget: cosy_60 targets 16.6 ms; auto_120 targets 16.6 ms floor (protects 60+ fps thermals).
    const targetMs = this.frameRatePreference === 'cosy_60' ? 16.67 : 14.5;
    const clampedDt = Math.min(dtSec, 0.1);

    if (avgMs > targetMs * 1.15) {
      this.slowAccumSec += clampedDt;
      this.fastAccumSec = 0;
      if (this.slowAccumSec >= 2.0 && this.currentDpr > this.minDpr + 0.01) {
        this.currentDpr = Math.max(this.minDpr, roundStep(this.currentDpr - 0.125, 0.125));
        this.renderer.setPixelRatio(this.currentDpr);
        this.renderer.setSize(this.width, this.height, false);
        this.slowAccumSec = 0;
      }
    } else if (avgMs < targetMs * 0.75) {
      this.fastAccumSec += clampedDt;
      this.slowAccumSec = 0;
      if (this.fastAccumSec >= 6.0 && this.currentDpr < this.maxDpr - 0.01) {
        this.currentDpr = Math.min(this.maxDpr, roundStep(this.currentDpr + 0.125, 0.125));
        this.renderer.setPixelRatio(this.currentDpr);
        this.renderer.setSize(this.width, this.height, false);
        this.fastAccumSec = 0;
      }
    } else {
      this.slowAccumSec = Math.max(0, this.slowAccumSec - clampedDt * 0.5);
      this.fastAccumSec = Math.max(0, this.fastAccumSec - clampedDt * 0.5);
    }
  }

  getPerfStats(): RendererPerfStats {
    const fps = this.emaFrameMs > 0.1 ? Math.round(1000 / this.emaFrameMs) : 60;
    const programs = this.renderer?.info.programs ? this.renderer.info.programs.length : 0;
    return {
      fps,
      frameTimeMs: Number(this.emaFrameMs.toFixed(2)),
      dpr: Number(this.currentDpr.toFixed(3)),
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      programs,
      webglMode: this.webglMode,
      frameRatePreference: this.frameRatePreference,
    };
  }

  getSize(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.resizeObserver?.disconnect();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onWindowResize);
    }
    this.resizeListeners = [];
    this.renderer?.dispose();
    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
  }
}

/**
 * Builds the warm golden-hour Farmhouse Kitchen lighting rig:
 * - Single hero directional sun pouring through the north-east cottage window with texel-snapped soft shadows
 * - Pastel sky/warm-terracotta hemisphere fill (zero harsh black shadows)
 * - Soft cool-cream bounce rim light
 * - Subtle warm amber hearth glow near the stove & Sunday Roast 2.0
 */
export function createKitchenLightingRig(): KitchenLightingRig {
  const group = new THREE.Group();
  group.name = 'KitchenLightingRig';

  // Hemisphere bounce keeps shadowed faces rich, warm, and storybook-pastel.
  const hemisphere = new THREE.HemisphereLight('#DCEEFF', '#C9A882', 1.12);
  hemisphere.position.set(0, 6, 0);
  group.add(hemisphere);

  // Hero golden-hour sunlight streaming from north-east window angle.
  const sun = new THREE.DirectionalLight('#FFF3DA', 2.15);
  sun.position.set(4.5, 8.2, 3.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  sun.shadow.camera.near = 1.0;
  sun.shadow.camera.far = 22.0;
  sun.shadow.camera.left = -SHADOW_EXTENT;
  sun.shadow.camera.right = SHADOW_EXTENT;
  sun.shadow.camera.top = SHADOW_EXTENT;
  sun.shadow.camera.bottom = -SHADOW_EXTENT;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.028;
  sun.shadow.radius = 2.6;
  group.add(sun);
  group.add(sun.target);

  // Gentle cool-morning window fill from the north bay so cabinetry bevels sing.
  const windowFill = new THREE.DirectionalLight('#E3F2FA', 0.52);
  windowFill.position.set(-2.5, 4.2, -5.5);
  group.add(windowFill);

  // Warm subtle amber hearth accent beside the cast-iron range & copper cauldron.
  const hearthGlow = new THREE.PointLight('#FFBD70', 0.85, 7.2, 1.8);
  hearthGlow.position.set(-2.45, 1.45, -1.9);
  group.add(hearthGlow);

  const sunOffset = new THREE.Vector3(4.5, 8.2, 3.8);
  const texelWorldSize = (SHADOW_EXTENT * 2) / SHADOW_MAP_SIZE;

  return {
    group,
    sun,
    hemisphere,
    windowFill,
    hearthGlow,
    focusShadowsOn(worldX: number, worldZ: number): void {
      const snappedX = Math.round(worldX / texelWorldSize) * texelWorldSize;
      const snappedZ = Math.round(worldZ / texelWorldSize) * texelWorldSize;
      sun.target.position.set(snappedX, 0, snappedZ);
      sun.position.set(
        snappedX + sunOffset.x,
        sunOffset.y,
        snappedZ + sunOffset.z,
      );
      sun.target.updateMatrixWorld();
    },
    dispose(): void {
      sun.shadow.map?.dispose();
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundStep(value: number, step: number): number {
  return Math.round(value / step) * step;
}
