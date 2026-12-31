import {
  DEFAULT_PLAYER_SETTINGS,
  type ActiveInputMode,
  type FrameInputState,
  type PlayerSettings,
} from '../core/types';

export interface VirtualStickVisualState {
  readonly active: boolean;
  readonly originX: number;
  readonly originY: number;
  readonly knobX: number;
  readonly knobY: number;
  readonly normalizedX: number;
  readonly normalizedY: number;
}

export interface TapCanvasEvent {
  readonly ndcX: number;
  readonly ndcY: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pointerType: string;
}

export interface InputManagerCallbacks {
  readonly onPauseToggle?: () => void;
  readonly onCanvasTap?: (tap: TapCanvasEvent) => void;
  readonly onModeChange?: (mode: ActiveInputMode) => void;
  readonly onVirtualStickChange?: (stick: VirtualStickVisualState) => void;
  readonly onFirstUserGesture?: () => void;
  /**
   * Optional hit-test callback for iPad touch ergonomics: returning true when a
   * touch starts over a grimy washable surface starts 1-finger direct wash right
   * under the finger without requiring Spray Lock, while empty/clean touches orbit.
   */
  readonly shouldDirectWashTouchAt?: (ndcX: number, ndcY: number) => boolean;
  /**
   * Optional high-priority direct-wash check (e.g. grimy creatures) tested BEFORE
   * spawning the bottom-left floating movement thumbstick so scrubbing a creature
   * sitting in the lower-left feels effortless.
   */
  readonly shouldPrioritizeDirectTouchAt?: (ndcX: number, ndcY: number) => boolean;
}

interface MutableFrameInputState {
  mode: ActiveInputMode;
  moveX: number;
  moveY: number;
  lookDeltaX: number;
  lookDeltaY: number;
  spraying: boolean;
  directAimActive: boolean;
  aimNdcX: number;
  aimNdcY: number;
  penPressure: number;
  interactPressed: boolean;
  hopPressed: boolean;
  pingSpeckPressed: boolean;
  cycleGadgetDelta: -1 | 0 | 1;
}

const STICK_MAX_RADIUS_PX = 56;
const STICK_DEADZONE = 0.12;
const GAMEPAD_DEADZONE = 0.16;
const TAP_MAX_DURATION_MS = 260;
const TAP_MAX_MOVE_PX = 14;
const TOUCH_LOOK_RAD_PER_PX = 0.0046;
const MOUSE_LOOK_RAD_PER_PX = 0.0042;
const WHEEL_LOOK_RAD_PER_PX = 0.0022;
const GAMEPAD_LOOK_RAD_PER_SEC = 2.35;
const LEFT_STICK_ZONE_X_RATIO = 0.36;
const LEFT_STICK_ZONE_MIN_Y_RATIO = 0.52;
const ALMANAC_SAFE_X = 124;
const ALMANAC_SAFE_Y = 54;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function applyRadialDeadzone(x: number, y: number, deadzone: number, out: { x: number; y: number }): void {
  const len = Math.hypot(x, y);
  if (len <= deadzone || len === 0) {
    out.x = 0;
    out.y = 0;
    return;
  }
  const scaled = Math.min(1, (len - deadzone) / (1 - deadzone));
  const inv = scaled / len;
  out.x = x * inv;
  out.y = y * inv;
}

/**
 * Unified iPad-first input manager supporting:
 *   - Touch-first floating left-thumb movement stick + right-side orbit drag & direct spray aim
 *   - Apple Pencil (`pointerType === 'pen'`) direct-point aim + pressure fan shaping
 *   - Standard Gamepad API sticks, triggers & face buttons with live mode switching
 *   - Desktop fallback (WASD/Arrows, mouse drag look, left-click/Space spray, E interact, Q Pip's Ping)
 *
 * Preallocates its per-frame state object so `poll()` makes zero heap allocations per frame.
 */
export class InputManager {
  private readonly target: HTMLElement;
  private readonly callbacks: InputManagerCallbacks;
  private settings: PlayerSettings = DEFAULT_PLAYER_SETTINGS;
  private paused = false;
  private disposed = false;
  private hasFiredFirstGesture = false;

  // Preallocated output state (zero per-frame GC)
  private readonly frame: MutableFrameInputState = {
    mode: 'touch',
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    spraying: false,
    directAimActive: false,
    aimNdcX: 0,
    aimNdcY: 0,
    penPressure: 0.5,
    interactPressed: false,
    hopPressed: false,
    pingSpeckPressed: false,
    cycleGadgetDelta: 0,
  };

  private readonly scratchVec = { x: 0, y: 0 };

  // Active mode
  private mode: ActiveInputMode = 'touch';

  // Touch floating left thumbstick state
  private stickPointerId: number | null = null;
  private stickOriginX = 0;
  private stickOriginY = 0;
  private stickKnobX = 0;
  private stickKnobY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;

  // Touch right-side drag / direct-aim & 2-finger orbit state
  private rightTouchPointerId: number | null = null;
  private secondOrbitPointerId: number | null = null;
  private rightTouchStartX = 0;
  private rightTouchStartY = 0;
  private rightTouchLastX = 0;
  private rightTouchLastY = 0;
  private secondTouchLastX = 0;
  private secondTouchLastY = 0;
  private rightTouchStartTime = 0;
  private rightTouchMoved = false;
  private rightTouchAimMode = false;
  private touchAimNdcX = 0;
  private touchAimNdcY = 0;

  // Apple Pencil state
  private penPointerId: number | null = null;
  private penDown = false;
  private penHoverActive = false;
  private penNdcX = 0;
  private penNdcY = 0;
  private penPressure = 0.5;

  // Desktop mouse state
  private mouseSpraying = false;
  private mouseOrbiting = false;
  private mouseOrbitPointerId: number | null = null;
  private mouseSprayPointerId: number | null = null;
  private mouseLastX = 0;
  private mouseLastY = 0;
  private mouseDownStartX = 0;
  private mouseDownStartY = 0;
  private mouseDownStartTime = 0;
  private mouseMoved = false;
  private mouseNdcX = 0;
  private mouseNdcY = 0;
  private mouseAimActive = false;

  // Keyboard state
  private readonly keysDown = new Set<string>();

  // On-screen HUD touch button states
  private uiSprayHeld = false;
  private uiSprayToggled = false;

  // Accumulated look deltas cleared each poll
  private accumLookX = 0;
  private accumLookY = 0;

  // Edge-triggered one-frame actions
  private pendingInteract = false;
  private pendingHop = false;
  private pendingPingSpeck = false;
  private pendingCycleGadget: -1 | 0 | 1 = 0;

  // Previous gamepad button states for edge detection
  private prevGamepadInteract = false;
  private prevGamepadHop = false;
  private prevGamepadPing = false;
  private prevGamepadLb = false;
  private prevGamepadRb = false;
  private prevGamepadPause = false;

  private readonly stickVisual: {
    active: boolean;
    originX: number;
    originY: number;
    knobX: number;
    knobY: number;
    normalizedX: number;
    normalizedY: number;
  } = {
    active: false,
    originX: 0,
    originY: 0,
    knobX: 0,
    knobY: 0,
    normalizedX: 0,
    normalizedY: 0,
  };

  constructor(target: HTMLElement, callbacks: InputManagerCallbacks = {}) {
    this.target = target;
    this.callbacks = callbacks;

    // Detect likely initial mode without locking out switching
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      this.mode = coarse ? 'touch' : 'keyboard_mouse';
      this.frame.mode = this.mode;
    }

    this.attachListeners();
  }

  public updateSettings(settings: PlayerSettings): void {
    this.settings = settings;
  }

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      this.clearHeldInputs();
    }
  }

  public getMode(): ActiveInputMode {
    return this.mode;
  }

  public isSprayLockActive(): boolean {
    return this.uiSprayToggled;
  }

  public setSprayLock(active: boolean): void {
    this.uiSprayToggled = active;
  }

  public toggleSprayLock(): boolean {
    this.uiSprayToggled = !this.uiSprayToggled;
    this.fireFirstGesture();
    return this.uiSprayToggled;
  }

  public setUiSprayHeld(held: boolean): void {
    if (held) {
      this.fireFirstGesture();
      this.setMode('touch');
    }
    this.uiSprayHeld = held;
  }

  public triggerInteract(): void {
    this.fireFirstGesture();
    this.pendingInteract = true;
  }

  public triggerPingSpeck(): void {
    this.fireFirstGesture();
    this.pendingPingSpeck = true;
  }

  public triggerHop(): void {
    this.fireFirstGesture();
    this.pendingHop = true;
  }

  public getVirtualStickVisual(): Readonly<VirtualStickVisualState> {
    return this.stickVisual;
  }

  /**
   * Samples unified input for the current frame. Zero allocations per call.
   */
  public poll(dtSec: number): Readonly<FrameInputState> {
    const dt = clamp(dtSec, 0, 0.1);

    if (this.paused) {
      this.frame.mode = this.mode;
      this.frame.moveX = 0;
      this.frame.moveY = 0;
      this.frame.lookDeltaX = 0;
      this.frame.lookDeltaY = 0;
      this.frame.spraying = false;
      this.frame.directAimActive = false;
      this.frame.aimNdcX = 0;
      this.frame.aimNdcY = 0;
      this.frame.penPressure = 0.5;
      this.frame.interactPressed = false;
      this.frame.hopPressed = false;
      this.frame.pingSpeckPressed = false;
      this.frame.cycleGadgetDelta = 0;
      this.accumLookX = 0;
      this.accumLookY = 0;
      this.pendingInteract = false;
      this.pendingHop = false;
      this.pendingPingSpeck = false;
      this.pendingCycleGadget = 0;
      return this.frame;
    }

    // 1. Keyboard movement
    let kbX = 0;
    let kbY = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) kbX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) kbX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) kbY += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) kbY -= 1;
    if (kbX !== 0 && kbY !== 0) {
      const inv = Math.SQRT1_2;
      kbX *= inv;
      kbY *= inv;
    }

    // 2. Gamepad polling
    let gpMoveX = 0;
    let gpMoveY = 0;
    let gpLookX = 0;
    let gpLookY = 0;
    let gpSpraying = false;

    const pad = this.readPrimaryGamepad();
    if (pad) {
      const lx = pad.axes[0] ?? 0;
      const ly = pad.axes[1] ?? 0;
      applyRadialDeadzone(lx, -ly, GAMEPAD_DEADZONE, this.scratchVec);
      gpMoveX = this.scratchVec.x;
      gpMoveY = this.scratchVec.y;

      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;
      applyRadialDeadzone(rx, ry, GAMEPAD_DEADZONE, this.scratchVec);
      if (this.scratchVec.x !== 0 || this.scratchVec.y !== 0) {
        const sens = this.settings.cameraSensitivity;
        const ySign = this.settings.invertCameraY ? -1 : 1;
        gpLookX = this.scratchVec.x * GAMEPAD_LOOK_RAD_PER_SEC * sens * dt;
        gpLookY = this.scratchVec.y * GAMEPAD_LOOK_RAD_PER_SEC * sens * dt * ySign;
      }

      const rt = pad.buttons[7];
      const xBtn = pad.buttons[2];
      gpSpraying = Boolean((rt && (rt.pressed || rt.value > 0.2)) || xBtn?.pressed);

      const aPressed = Boolean(pad.buttons[0]?.pressed);
      const bPressed = Boolean(pad.buttons[1]?.pressed);
      const yPressed = Boolean(pad.buttons[3]?.pressed);
      const lbPressed = Boolean(pad.buttons[4]?.pressed);
      const rbPressed = Boolean(pad.buttons[5]?.pressed);
      const startPressed = Boolean(pad.buttons[9]?.pressed);

      if (aPressed && !this.prevGamepadInteract) {
        this.pendingInteract = true;
        this.pendingHop = true;
      }
      if (bPressed && !this.prevGamepadHop) {
        this.pendingHop = true;
      }
      if (yPressed && !this.prevGamepadPing) {
        this.pendingPingSpeck = true;
      }
      if (lbPressed && !this.prevGamepadLb) {
        this.pendingCycleGadget = -1;
      } else if (rbPressed && !this.prevGamepadRb) {
        this.pendingCycleGadget = 1;
      }
      if (startPressed && !this.prevGamepadPause) {
        this.callbacks.onPauseToggle?.();
      }

      const padActive =
        gpMoveX !== 0 ||
        gpMoveY !== 0 ||
        gpLookX !== 0 ||
        gpLookY !== 0 ||
        gpSpraying ||
        aPressed ||
        bPressed ||
        yPressed ||
        lbPressed ||
        rbPressed ||
        startPressed;

      if (padActive) {
        this.fireFirstGesture();
        this.setMode('gamepad');
      }

      this.prevGamepadInteract = aPressed;
      this.prevGamepadHop = bPressed;
      this.prevGamepadPing = yPressed;
      this.prevGamepadLb = lbPressed;
      this.prevGamepadRb = rbPressed;
      this.prevGamepadPause = startPressed;
    } else {
      this.prevGamepadInteract = false;
      this.prevGamepadHop = false;
      this.prevGamepadPing = false;
      this.prevGamepadLb = false;
      this.prevGamepadRb = false;
      this.prevGamepadPause = false;
    }

    // 3. Combine movement sources (stick, keyboard, gamepad)
    let moveX = this.touchMoveX + kbX + gpMoveX;
    let moveY = this.touchMoveY + kbY + gpMoveY;
    const moveLen = Math.hypot(moveX, moveY);
    if (moveLen > 1) {
      moveX /= moveLen;
      moveY /= moveLen;
    }

    // 4. Determine spraying & direct aim
    const spaceSpraying = this.keysDown.has('Space');
    const spraying =
      this.penDown ||
      this.uiSprayHeld ||
      this.uiSprayToggled ||
      this.mouseSpraying ||
      spaceSpraying ||
      gpSpraying ||
      (this.rightTouchPointerId !== null && this.rightTouchAimMode);

    let directAimActive = false;
    let aimNdcX = 0;
    let aimNdcY = 0;
    let penPressure = 0.5;

    if (this.penDown || this.penHoverActive) {
      directAimActive = true;
      aimNdcX = this.penNdcX;
      aimNdcY = this.penNdcY;
      penPressure = this.penPressure;
    } else if (this.rightTouchPointerId !== null && this.rightTouchAimMode) {
      directAimActive = true;
      aimNdcX = this.touchAimNdcX;
      aimNdcY = this.touchAimNdcY;
      penPressure = 0.5;
    } else if (this.mouseSpraying && this.mouseAimActive) {
      directAimActive = true;
      aimNdcX = this.mouseNdcX;
      aimNdcY = this.mouseNdcY;
      penPressure = 0.5;
    } else if (spaceSpraying && this.mouseAimActive && !this.settings.autoAimSpray) {
      directAimActive = true;
      aimNdcX = this.mouseNdcX;
      aimNdcY = this.mouseNdcY;
      penPressure = 0.5;
    }

    // 5. Commit preallocated frame state
    this.frame.mode = this.mode;
    this.frame.moveX = moveX;
    this.frame.moveY = moveY;
    this.frame.lookDeltaX = this.accumLookX + gpLookX;
    this.frame.lookDeltaY = this.accumLookY + gpLookY;
    this.frame.spraying = spraying;
    this.frame.directAimActive = directAimActive;
    this.frame.aimNdcX = aimNdcX;
    this.frame.aimNdcY = aimNdcY;
    this.frame.penPressure = penPressure;
    this.frame.interactPressed = this.pendingInteract;
    this.frame.hopPressed = this.pendingHop;
    this.frame.pingSpeckPressed = this.pendingPingSpeck;
    this.frame.cycleGadgetDelta = this.pendingCycleGadget;

    // 6. Reset one-frame accumulators
    this.accumLookX = 0;
    this.accumLookY = 0;
    this.pendingInteract = false;
    this.pendingHop = false;
    this.pendingPingSpeck = false;
    this.pendingCycleGadget = 0;

    return this.frame;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.detachListeners();
    this.clearHeldInputs();
  }

  private clearHeldInputs(): void {
    this.keysDown.clear();
    this.uiSprayHeld = false;
    this.mouseSpraying = false;
    this.mouseOrbiting = false;
    this.mouseOrbitPointerId = null;
    this.mouseSprayPointerId = null;
    this.penDown = false;
    this.penPointerId = null;
    this.rightTouchPointerId = null;
    this.secondOrbitPointerId = null;
    this.rightTouchAimMode = false;
    this.resetVirtualStick();
  }

  private setMode(next: ActiveInputMode): void {
    if (this.mode === next) return;
    this.mode = next;
    this.callbacks.onModeChange?.(next);
  }

  private fireFirstGesture(): void {
    if (this.hasFiredFirstGesture) return;
    this.hasFiredFirstGesture = true;
    this.callbacks.onFirstUserGesture?.();
  }

  private readPrimaryGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const pads = navigator.getGamepads();
    if (!pads) return null;
    for (let i = 0; i < pads.length; i += 1) {
      const p = pads[i];
      if (p && p.connected) return p;
    }
    return null;
  }

  private clientToNdc(clientX: number, clientY: number, out: { x: number; y: number }): void {
    const rect = this.target.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth || 1);
    const h = Math.max(1, rect.height || window.innerHeight || 1);
    out.x = clamp(((clientX - rect.left) / w) * 2 - 1, -1, 1);
    out.y = clamp(-(((clientY - rect.top) / h) * 2 - 1), -1, 1);
  }

  private isInAlmanacSafeZone(clientX: number, clientY: number): boolean {
    return clientX <= ALMANAC_SAFE_X && clientY <= ALMANAC_SAFE_Y;
  }

  private resetVirtualStick(): void {
    const wasActive = this.stickVisual.active;
    this.stickPointerId = null;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.stickVisual.active = false;
    this.stickVisual.normalizedX = 0;
    this.stickVisual.normalizedY = 0;
    if (wasActive) {
      this.callbacks.onVirtualStickChange?.(this.stickVisual);
    }
  }

  private updateVirtualStick(clientX: number, clientY: number): void {
    const dx = clientX - this.stickOriginX;
    const dy = clientY - this.stickOriginY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, STICK_MAX_RADIUS_PX);
    const angle = dist > 0 ? Math.atan2(dy, dx) : 0;

    this.stickKnobX = this.stickOriginX + Math.cos(angle) * clampedDist;
    this.stickKnobY = this.stickOriginY + Math.sin(angle) * clampedDist;

    const rawX = (this.stickKnobX - this.stickOriginX) / STICK_MAX_RADIUS_PX;
    const rawY = -(this.stickKnobY - this.stickOriginY) / STICK_MAX_RADIUS_PX; // up = +1 forward
    applyRadialDeadzone(rawX, rawY, STICK_DEADZONE, this.scratchVec);

    this.touchMoveX = this.scratchVec.x;
    this.touchMoveY = this.scratchVec.y;
    this.stickVisual.active = true;
    this.stickVisual.originX = this.stickOriginX;
    this.stickVisual.originY = this.stickOriginY;
    this.stickVisual.knobX = this.stickKnobX;
    this.stickVisual.knobY = this.stickKnobY;
    this.stickVisual.normalizedX = this.touchMoveX;
    this.stickVisual.normalizedY = this.touchMoveY;
    this.callbacks.onVirtualStickChange?.(this.stickVisual);
  }

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    if (this.paused) return;
    if (this.isInAlmanacSafeZone(ev.clientX, ev.clientY)) return;

    this.fireFirstGesture();

    // 1. Apple Pencil (`pointerType === 'pen'`) — precision direct-point spray aiming
    if (ev.pointerType === 'pen') {
      ev.preventDefault();
      this.setMode('pencil');
      this.penPointerId = ev.pointerId;
      this.penDown = true;
      this.penHoverActive = true;
      this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
      this.penNdcX = this.scratchVec.x;
      this.penNdcY = this.scratchVec.y;
      this.penPressure = ev.pressure > 0 ? clamp(ev.pressure, 0.05, 1) : 0.5;
      try {
        this.target.setPointerCapture(ev.pointerId);
      } catch {
        // Synthetic events in tests may not support capture
      }
      return;
    }

    // 2. Touch — bottom-left floating thumbstick; 1-finger wash directly on grimy surfaces;
    // empty/clean drag or 2-finger drag orbits camera smoothly
    if (ev.pointerType === 'touch') {
      ev.preventDefault();
      this.setMode('touch');
      const rect = this.target.getBoundingClientRect();
      const w = Math.max(1, rect.width || window.innerWidth || 1);
      const h = Math.max(1, rect.height || window.innerHeight || 1);
      const relX = (ev.clientX - rect.left) / w;
      const relY = (ev.clientY - rect.top) / h;

      const inBottomLeftStickZone =
        relX < LEFT_STICK_ZONE_X_RATIO && relY >= LEFT_STICK_ZONE_MIN_Y_RATIO;

      this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
      const touchNdcX = this.scratchVec.x;
      const touchNdcY = this.scratchVec.y;
      const prioritizeDirectWash =
        this.rightTouchPointerId === null &&
        (this.callbacks.shouldPrioritizeDirectTouchAt?.(touchNdcX, touchNdcY) ?? false);

      if (
        inBottomLeftStickZone &&
        !prioritizeDirectWash &&
        this.stickPointerId === null &&
        this.secondOrbitPointerId === null
      ) {
        this.stickPointerId = ev.pointerId;
        this.stickOriginX = ev.clientX;
        this.stickOriginY = ev.clientY;
        this.updateVirtualStick(ev.clientX, ev.clientY);
      } else if (this.rightTouchPointerId === null) {
        this.rightTouchPointerId = ev.pointerId;
        this.rightTouchStartX = ev.clientX;
        this.rightTouchStartY = ev.clientY;
        this.rightTouchLastX = ev.clientX;
        this.rightTouchLastY = ev.clientY;
        this.rightTouchStartTime = performance.now();
        this.rightTouchMoved = false;
        this.touchAimNdcX = touchNdcX;
        this.touchAimNdcY = touchNdcY;
        const hitGrime =
          prioritizeDirectWash ||
          (this.callbacks.shouldDirectWashTouchAt?.(this.touchAimNdcX, this.touchAimNdcY) ?? false);
        this.rightTouchAimMode = this.uiSprayToggled || this.uiSprayHeld || hitGrime;
      } else if (this.secondOrbitPointerId === null) {
        // Two-finger gesture anywhere smoothly switches to camera orbit without spraying
        this.secondOrbitPointerId = ev.pointerId;
        this.secondTouchLastX = ev.clientX;
        this.secondTouchLastY = ev.clientY;
        this.rightTouchAimMode = false;
        this.rightTouchMoved = true;
      }

      try {
        this.target.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore synthetic capture failures
      }
      return;
    }

    // 3. Mouse fallback — left-click sprays & aims directly; right-click or Shift+drag orbits camera
    this.setMode('keyboard_mouse');
    this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
    this.mouseNdcX = this.scratchVec.x;
    this.mouseNdcY = this.scratchVec.y;
    this.mouseAimActive = true;

    const wantsOrbit = ev.button === 2 || ev.button === 1 || (ev.button === 0 && ev.shiftKey);
    if (wantsOrbit) {
      ev.preventDefault();
      this.mouseOrbiting = true;
      this.mouseOrbitPointerId = ev.pointerId;
      this.mouseLastX = ev.clientX;
      this.mouseLastY = ev.clientY;
    } else if (ev.button === 0) {
      this.mouseSpraying = true;
      this.mouseSprayPointerId = ev.pointerId;
      this.mouseDownStartX = ev.clientX;
      this.mouseDownStartY = ev.clientY;
      this.mouseDownStartTime = performance.now();
      this.mouseMoved = false;
    }

    try {
      this.target.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
  };

  private readonly handlePointerMove = (ev: PointerEvent): void => {
    if (this.paused) return;

    // Apple Pencil hover & drag
    if (ev.pointerType === 'pen') {
      this.setMode('pencil');
      this.penHoverActive = true;
      this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
      this.penNdcX = this.scratchVec.x;
      this.penNdcY = this.scratchVec.y;
      if (this.penDown && ev.pointerId === this.penPointerId) {
        this.penPressure = ev.pressure > 0 ? clamp(ev.pressure, 0.05, 1) : 0.5;
      }
      return;
    }

    // Touch stick & right-side look / direct spray aim
    if (ev.pointerType === 'touch') {
      if (ev.pointerId === this.stickPointerId) {
        ev.preventDefault();
        this.updateVirtualStick(ev.clientX, ev.clientY);
        return;
      }
      if (ev.pointerId === this.rightTouchPointerId) {
        ev.preventDefault();
        const dx = ev.clientX - this.rightTouchLastX;
        const dy = ev.clientY - this.rightTouchLastY;
        this.rightTouchLastX = ev.clientX;
        this.rightTouchLastY = ev.clientY;

        if (
          !this.rightTouchMoved &&
          Math.hypot(ev.clientX - this.rightTouchStartX, ev.clientY - this.rightTouchStartY) > TAP_MAX_MOVE_PX
        ) {
          this.rightTouchMoved = true;
        }

        if (this.rightTouchAimMode && this.secondOrbitPointerId === null) {
          this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
          this.touchAimNdcX = this.scratchVec.x;
          this.touchAimNdcY = this.scratchVec.y;
        } else {
          const sens = this.settings.cameraSensitivity;
          const ySign = this.settings.invertCameraY ? -1 : 1;
          const scale = this.secondOrbitPointerId !== null ? 0.55 : 1.0;
          this.accumLookX += dx * TOUCH_LOOK_RAD_PER_PX * sens * scale;
          this.accumLookY += dy * TOUCH_LOOK_RAD_PER_PX * sens * ySign * scale;
        }
        return;
      }
      if (ev.pointerId === this.secondOrbitPointerId) {
        ev.preventDefault();
        const dx = ev.clientX - this.secondTouchLastX;
        const dy = ev.clientY - this.secondTouchLastY;
        this.secondTouchLastX = ev.clientX;
        this.secondTouchLastY = ev.clientY;
        const sens = this.settings.cameraSensitivity;
        const ySign = this.settings.invertCameraY ? -1 : 1;
        this.accumLookX += dx * TOUCH_LOOK_RAD_PER_PX * sens * 0.55;
        this.accumLookY += dy * TOUCH_LOOK_RAD_PER_PX * sens * ySign * 0.55;
      }
      return;
    }

    // Mouse hover / orbit / spray aim
    this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
    this.mouseNdcX = this.scratchVec.x;
    this.mouseNdcY = this.scratchVec.y;
    this.mouseAimActive = true;

    if (this.mouseOrbiting && ev.pointerId === this.mouseOrbitPointerId) {
      const dx = ev.clientX - this.mouseLastX;
      const dy = ev.clientY - this.mouseLastY;
      this.mouseLastX = ev.clientX;
      this.mouseLastY = ev.clientY;
      const sens = this.settings.cameraSensitivity;
      const ySign = this.settings.invertCameraY ? -1 : 1;
      this.accumLookX += dx * MOUSE_LOOK_RAD_PER_PX * sens;
      this.accumLookY += dy * MOUSE_LOOK_RAD_PER_PX * sens * ySign;
    } else if (this.mouseSpraying && ev.pointerId === this.mouseSprayPointerId) {
      if (
        !this.mouseMoved &&
        Math.hypot(ev.clientX - this.mouseDownStartX, ev.clientY - this.mouseDownStartY) > TAP_MAX_MOVE_PX
      ) {
        this.mouseMoved = true;
      }
    }
  };

  private readonly handlePointerUpOrCancel = (ev: PointerEvent): void => {
    try {
      if (this.target.hasPointerCapture(ev.pointerId)) {
        this.target.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // Ignore synthetic capture failures
    }

    if (ev.pointerType === 'pen' && ev.pointerId === this.penPointerId) {
      this.penDown = false;
      this.penPointerId = null;
      return;
    }

    if (ev.pointerType === 'touch') {
      if (ev.pointerId === this.stickPointerId) {
        this.resetVirtualStick();
        return;
      }
      if (ev.pointerId === this.secondOrbitPointerId) {
        this.secondOrbitPointerId = null;
        return;
      }
      if (ev.pointerId === this.rightTouchPointerId) {
        const elapsed = performance.now() - this.rightTouchStartTime;
        const wasTap =
          ev.type === 'pointerup' &&
          !this.rightTouchMoved &&
          this.secondOrbitPointerId === null &&
          elapsed <= TAP_MAX_DURATION_MS;
        if (this.secondOrbitPointerId !== null) {
          // Promote remaining finger to primary orbit finger cleanly
          this.rightTouchPointerId = this.secondOrbitPointerId;
          this.rightTouchLastX = this.secondTouchLastX;
          this.rightTouchLastY = this.secondTouchLastY;
          this.secondOrbitPointerId = null;
          this.rightTouchAimMode = false;
          this.rightTouchMoved = true;
        } else {
          this.rightTouchPointerId = null;
          this.rightTouchAimMode = false;
        }
        if (wasTap && !this.paused) {
          this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
          this.callbacks.onCanvasTap?.({
            ndcX: this.scratchVec.x,
            ndcY: this.scratchVec.y,
            clientX: ev.clientX,
            clientY: ev.clientY,
            pointerType: 'touch',
          });
        }
      }
      return;
    }

    if (ev.pointerId === this.mouseOrbitPointerId) {
      this.mouseOrbiting = false;
      this.mouseOrbitPointerId = null;
    }
    if (ev.pointerId === this.mouseSprayPointerId) {
      const elapsed = performance.now() - this.mouseDownStartTime;
      const wasTap = ev.type === 'pointerup' && !this.mouseMoved && elapsed <= TAP_MAX_DURATION_MS;
      this.mouseSpraying = false;
      this.mouseSprayPointerId = null;
      if (wasTap && !this.paused) {
        this.clientToNdc(ev.clientX, ev.clientY, this.scratchVec);
        this.callbacks.onCanvasTap?.({
          ndcX: this.scratchVec.x,
          ndcY: this.scratchVec.y,
          clientX: ev.clientX,
          clientY: ev.clientY,
          pointerType: 'mouse',
        });
      }
    }
  };

  private readonly handlePointerLeave = (ev: PointerEvent): void => {
    if (ev.pointerType === 'pen') {
      this.penHoverActive = false;
      this.penDown = false;
      this.penPointerId = null;
    } else if (ev.pointerType === 'mouse' && !this.mouseSpraying && !this.mouseOrbiting) {
      this.mouseAimActive = false;
    }
  };

  private readonly handleContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
  };

  private readonly handleWheel = (ev: WheelEvent): void => {
    if (this.paused) return;
    // Trackpad two-finger swipe / horizontal scroll gently orbits camera on desktop
    ev.preventDefault();
    this.setMode('keyboard_mouse');
    const sens = this.settings.cameraSensitivity;
    const ySign = this.settings.invertCameraY ? -1 : 1;
    this.accumLookX += ev.deltaX * WHEEL_LOOK_RAD_PER_PX * sens;
    if (Math.abs(ev.deltaY) > 0 && !ev.ctrlKey) {
      this.accumLookY += ev.deltaY * WHEEL_LOOK_RAD_PER_PX * 0.65 * sens * ySign;
    }
  };

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    // Do not steal typing inside settings inputs
    const targetEl = ev.target as HTMLElement | null;
    if (targetEl && (targetEl.tagName === 'INPUT' || targetEl.tagName === 'TEXTAREA' || targetEl.tagName === 'SELECT')) {
      return;
    }

    this.fireFirstGesture();
    this.setMode('keyboard_mouse');

    if (ev.code === 'Escape') {
      if (!ev.repeat) {
        this.callbacks.onPauseToggle?.();
      }
      return;
    }

    if (this.paused) return;

    if (ev.code === 'Space' || ev.code.startsWith('Arrow')) {
      ev.preventDefault();
    }

    if (!ev.repeat) {
      if (ev.code === 'KeyE') {
        this.pendingInteract = true;
      } else if (ev.code === 'KeyF') {
        this.pendingHop = true;
      } else if (ev.code === 'KeyQ') {
        this.pendingPingSpeck = true;
      } else if (ev.code === 'BracketLeft') {
        this.pendingCycleGadget = -1;
      } else if (ev.code === 'BracketRight') {
        this.pendingCycleGadget = 1;
      }
    }

    this.keysDown.add(ev.code);
  };

  private readonly handleKeyUp = (ev: KeyboardEvent): void => {
    this.keysDown.delete(ev.code);
  };

  private readonly handleWindowBlur = (): void => {
    this.clearHeldInputs();
  };

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      this.clearHeldInputs();
    }
  };

  private attachListeners(): void {
    this.target.addEventListener('pointerdown', this.handlePointerDown, { passive: false });
    this.target.addEventListener('pointermove', this.handlePointerMove, { passive: false });
    this.target.addEventListener('pointerup', this.handlePointerUpOrCancel);
    this.target.addEventListener('pointercancel', this.handlePointerUpOrCancel);
    this.target.addEventListener('pointerleave', this.handlePointerLeave);
    this.target.addEventListener('contextmenu', this.handleContextMenu);
    this.target.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private detachListeners(): void {
    this.target.removeEventListener('pointerdown', this.handlePointerDown);
    this.target.removeEventListener('pointermove', this.handlePointerMove);
    this.target.removeEventListener('pointerup', this.handlePointerUpOrCancel);
    this.target.removeEventListener('pointercancel', this.handlePointerUpOrCancel);
    this.target.removeEventListener('pointerleave', this.handlePointerLeave);
    this.target.removeEventListener('contextmenu', this.handleContextMenu);
    this.target.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
  }
}
